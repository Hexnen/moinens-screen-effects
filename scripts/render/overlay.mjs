/* Moinen's Screen Effects: the OVERLAY on the page (DOM only; Foundry is touched only through `document` and the elements it finds).
   Placed right after #board, with the board's own stacking level: over the scene, UNDER all of Foundry's interface, so no window,
   panel, bar or button is ever covered, and the pointer passes through (pointer-events none). It stops at the sidebar's content.
   The placement after #board and the sidebar inset follow dxcufgb's "Dxcufgb's screen effects" (MIT, see ATTRIBUTION.md).

   Two elements right after #board, bottom to top:
     #mse-overlay (normal blending), holding:
     .mse-drain-state  the map's colour drained for a lasting state (CSS backdrop filter; a transition glides it; display none at 0)
     .mse-drain-pulse  the colour drained for a moment (backdrop filter at full strength; its opacity runs the moment's own curve,
                       sampled from core/envelope.mjs, as a Web Animation; display none when the animation ends)
     #mse-canvas       the drawn layers (ink, red, lids), rendered by render/worker.mjs on an OffscreenCanvas (WebGL2), off this
                       thread; a MULTIPLY factor blended with mix-blend-mode: multiply, so it must be its own element in the page's
                       root stacking context (inside the overlay it would only blend with the overlay); shown only while active
   Without workers / OffscreenCanvas / WebGL2 a plain CSS look stands in (.mse-fb-*: two gradients run by Web Animations).
   Nothing runs per frame on this page: no requestAnimationFrame, no timers while idle. */
import { planEvent, eventLayers, drainKeys, STATES } from "../core/envelope.mjs";

const ID = "mse-overlay";
const MAX_W = 1280;               // the canvas is drawn at most this wide (the effects are soft; the GPU cost stays small)

export function createOverlay({ prefs = {}, onState = null, workerUrl = new URL("./worker.mjs", import.meta.url) } = {}) {
  const st = { prefs: { safe: false, calm: false, master: 1, drain: true, ...prefs }, mode: "none", worker: null, ready: null, active: false, states: {}, sidebarObs: null, size: [0, 0] };
  const el = document.createElement("div");
  el.id = ID;
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<div class="mse-drain mse-drain-state"></div><div class="mse-drain mse-drain-pulse"></div><div class="mse-fb mse-fb-ink"></div><div class="mse-fb mse-fb-red"></div>`;
  const drainState = el.querySelector(".mse-drain-state"), drainPulse = el.querySelector(".mse-drain-pulse");
  const fbInk = el.querySelector(".mse-fb-ink"), fbRed = el.querySelector(".mse-fb-red");
  const cv = document.createElement("canvas");
  cv.id = "mse-canvas";
  cv.setAttribute("aria-hidden", "true");
  let pulseAnim = null;

  function place() {
    const board = document.getElementById("board");
    if (board?.parentElement) {
      if (el.previousElementSibling !== board) board.after(el);
      const z = parseInt(getComputedStyle(board).zIndex, 10);
      if (Number.isFinite(z)) { el.style.zIndex = String(z); cv.style.zIndex = String(z); }
    } else if (!el.isConnected) document.body.prepend(el);
    if (el.nextElementSibling !== cv) el.after(cv);
  }
  function canvasSize() {
    const r = el.getBoundingClientRect();
    if (!r.width) return null;
    const k = Math.min(1, MAX_W / r.width);
    return [Math.max(2, Math.round(r.width * k)), Math.max(2, Math.round(r.height * k))];
  }
  function resize() {
    const s = canvasSize();
    if (!s || (s[0] === st.size[0] && s[1] === st.size[1])) return;
    st.size = s;
    if (st.mode === "gl") st.worker?.postMessage({ type: "size", w: s[0], h: s[1] });
  }
  /* keep off the sidebar's content (its width less its tab strip), followed as it opens, closes or the window changes */
  function watchSidebar() {
    const width = (id) => document.getElementById(id)?.getBoundingClientRect().width ?? 0;
    const apply = () => {
      const inset = width("sidebar") - width("sidebar-tabs");
      el.style.setProperty("--mse-sidebar", `${Math.max(0, Math.round(inset))}px`);
      cv.style.setProperty("--mse-sidebar", `${Math.max(0, Math.round(inset))}px`);
      resize();
    };
    apply();
    const watched = ["sidebar", "sidebar-tabs"].map((id) => document.getElementById(id)).filter(Boolean);
    if (watched.length && "ResizeObserver" in globalThis) {
      st.sidebarObs = new ResizeObserver(apply);
      for (const w of watched) st.sidebarObs.observe(w);
    }
    globalThis.addEventListener?.("resize", apply);
    return apply;
  }

  function startWorker() {
    const can = typeof cv.transferControlToOffscreen === "function" && typeof Worker === "function";
    if (!can) return Promise.resolve(fallback("no OffscreenCanvas"));
    return new Promise((resolve) => {
      let w;
      try { w = new Worker(workerUrl, { type: "module", name: "moinens-screen-effects" }); }
      catch (err) { resolve(fallback(String(err))); return; }
      const off = cv.transferControlToOffscreen();
      const s = canvasSize() ?? [960, 540];
      st.size = s;
      const done = setTimeout(() => resolve(fallback("worker timeout")), 15000);
      w.onmessage = (ev) => {
        const m = ev.data ?? {};
        if (m.type === "ready") { clearTimeout(done); st.mode = "gl"; st.link = m.link; resolve("gl"); }
        else if (m.type === "fail") { clearTimeout(done); st.failWhy = m.why; if (st.mode !== "gl") resolve(fallback(m.why)); else console.warn("moinens-screen-effects |", m.why); }
        else if (m.type === "active") { st.active = !!m.on; cv.classList.toggle("mse-on", st.active); onState?.("active", st.active); }
        else st.onMsg?.(m);
      };
      w.onerror = (e) => { clearTimeout(done); if (st.mode !== "gl") resolve(fallback(String(e?.message ?? e))); };
      st.worker = w;
      w.postMessage({ type: "init", canvas: off, w: s[0], h: s[1], prefs: workerPrefs() }, [off]);
    });
  }
  function fallback(why) {
    try { st.worker?.terminate(); } catch { /* gone */ }
    st.worker = null;
    st.mode = "css";
    st.failWhy = why;
    el.classList.add("mse-css");
    cv.remove();
    return "css";
  }
  const workerPrefs = () => ({ safe: !!st.prefs.safe, calm: !!st.prefs.calm, master: Number(st.prefs.master) || 0 });

  /* ---------------- the colour drain ---------------- */
  function drainFilter(d, dead) {
    if (d <= 0.004) return "";
    return `saturate(${(1 - 0.9 * d).toFixed(3)}) brightness(${(1 - 0.12 * d - 0.16 * dead).toFixed(3)})${dead > 0.01 ? ` contrast(${(1 + 0.06 * dead).toFixed(3)})` : ""}`;
  }
  function applyStateDrain() {
    const w = st.states, m = Number(st.prefs.master) || 0;
    const d = st.prefs.drain ? Math.max(w.broken ? 0.6 : 0, w.dying ? 0.72 : 0, w.dead ? 1 : 0, w.despair ? 0.32 : 0) * m : 0;
    const f = drainFilter(d, w.dead ? m : 0);
    if (f) {
      drainState.style.display = "block";
      drainState.classList.toggle("mse-full", !!w.dead);
      void drainState.offsetWidth;                         // so the transition starts from "none"
      drainState.style.backdropFilter = f; drainState.style.webkitBackdropFilter = f;
    } else if (drainState.style.display === "block") {
      drainState.style.backdropFilter = "saturate(1) brightness(1)"; drainState.style.webkitBackdropFilter = "saturate(1) brightness(1)";
      clearTimeout(st.drainOff);
      st.drainOff = setTimeout(() => { if (!drainFilter(st.prefs.drain ? 1 : 0, 0) || !Object.values(st.states).some(Boolean)) drainState.style.display = "none"; }, 1700);
    }
  }
  function pulseDrain(p) {
    if (!st.prefs.drain || typeof drainPulse.animate !== "function") return;
    const m = Number(st.prefs.master) || 0;
    const keys = drainKeys(p).map((k) => ({ offset: k.offset, opacity: Math.min(1, k.value * m) }));
    if (keys.every((k) => k.opacity < 0.01)) return;
    try { pulseAnim?.cancel(); } catch { /* none */ }
    drainPulse.style.display = "block";
    pulseAnim = drainPulse.animate(keys, { duration: p.dur, easing: "linear", fill: "forwards" });
    const mine = pulseAnim;
    mine.onfinish = () => { if (pulseAnim === mine) { drainPulse.style.display = "none"; pulseAnim = null; } };
  }

  /* ---------------- the CSS stand-in ---------------- */
  function fallbackPlay(p) {
    const m = Number(st.prefs.master) || 0, n = 14;
    const red = [], ink = [];
    for (let i = 0; i <= n; i++) {
      const z = eventLayers(p, p.dur * i / n);
      red.push({ offset: i / n, opacity: Math.min(1, z.red.amp * m), transform: `scale(${(1 + 0.05 * (1 - z.red.reach) - 0.02 * z.red.thud).toFixed(4)})` });
      ink.push({ offset: i / n, opacity: Math.min(1, z.ink.amp * m) });
    }
    fbRed.animate?.(red, { duration: p.dur, fill: "none" });
    fbInk.classList.toggle("mse-cold", p.kind === "stress");
    fbInk.animate?.(ink, { duration: p.dur, fill: "none" });
  }
  function fallbackStates() {
    const w = st.states;
    el.dataset.states = STATES.filter((s) => w[s]).join(" ");
  }

  const api = {
    el,
    canvas: cv,
    get mode() { return st.mode; },
    get active() { return st.active; },
    get failWhy() { return st.failWhy ?? null; },
    get link() { return st.link ?? null; },
    /** build the overlay and start the renderer (once); resolves to "gl" | "css" */
    start() {
      if (st.ready) return st.ready;
      place();
      watchSidebar();
      st.ready = startWorker().then((mode) => { if (mode === "gl" && Object.values(st.states).some(Boolean)) api.setStates(st.states); return mode; });
      return st.ready;
    },
    /** keep the overlay right after #board (another module may have put its own panes there since) */
    place,
    /** one moment: { kind: hit|crit|stress, strength 0..1, tier, focus: [x, y] 0..1 of the overlay } */
    play(ev) {
      const p = planEvent({ ...ev, safe: st.prefs.safe, calm: st.prefs.calm });
      if (st.mode === "gl") st.worker.postMessage({ type: "event", kind: ev.kind, strength: ev.strength, tier: ev.tier, focus: ev.focus });
      else if (st.mode === "css") fallbackPlay(p);
      if (ev.kind !== "stress") pulseDrain(p);
      return p;
    },
    /** the lasting states of the worn character: { broken, dying, dead, despair } booleans */
    setStates(s, { instant = false } = {}) {
      st.states = Object.fromEntries(STATES.map((k) => [k, !!s?.[k]]));
      if (st.mode === "gl") st.worker.postMessage({ type: "states", ...st.states, instant });
      else if (st.mode === "css") fallbackStates();
      applyStateDrain();
    },
    setPrefs(p) {
      st.prefs = { ...st.prefs, ...p };
      el.classList.toggle("mse-calm", !!st.prefs.calm);
      el.style.setProperty("--mse-master", String(Number(st.prefs.master) || 0));
      if (st.mode === "gl") st.worker.postMessage({ type: "prefs", prefs: workerPrefs() });
      applyStateDrain();
    },
    clear() {
      if (st.mode === "gl") st.worker.postMessage({ type: "clear" });
      st.states = {};
      try { pulseAnim?.cancel(); } catch { /* none */ }
      drainPulse.style.display = "none"; drainState.style.display = "none";
      el.dataset.states = "";
    },
    /** dev: the worker's own view of things */
    probe() {
      if (st.mode !== "gl") return Promise.resolve({ mode: st.mode, why: st.failWhy ?? null });
      return new Promise((res) => { st.onMsg = (m) => { if (m.type === "probe") { st.onMsg = null; res({ mode: st.mode, link: st.link, ...m }); } }; st.worker.postMessage({ type: "probe" }); });
    },
    /** dev (recording): a manual clock; tick(t ms) draws that instant and resolves when drawn */
    manual(on) { st.manual = !!on; st.lastTick = 0; st.worker?.postMessage({ type: "manual", on }); for (const a of el.getAnimations?.({ subtree: true }) ?? []) on ? a.pause() : a.play(); },
    tick(t) {
      /* page animations (the drain) follow the same manual clock: each is pinned to the tick it first showed up in */
      for (const a of el.getAnimations?.({ subtree: true }) ?? []) { a._mseAt ??= st.lastTick ?? t; a.pause(); a.currentTime = Math.max(0, t - a._mseAt); }
      st.lastTick = t;
      if (st.mode !== "gl") return Promise.resolve(null);
      return new Promise((res) => { st.onMsg = (m) => { if (m.type === "drawn" && m.t === t) { st.onMsg = null; res(m.z); } }; st.worker.postMessage({ type: "tick", t }); });
    },
    destroy() {
      try { st.worker?.terminate(); } catch { /* gone */ }
      st.sidebarObs?.disconnect();
      el.remove(); cv.remove();
    }
  };
  return api;
}
