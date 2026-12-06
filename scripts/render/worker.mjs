/* Moinen's Screen Effects: the RENDERER, in a module worker drawing on the overlay's OffscreenCanvas (WebGL2).
   Everything heavy is here, off the page's thread: the context, the shader's compile and link (a blocking link waits in this worker,
   never in Foundry's frame), and every frame. The page only posts a message per event or state change.
   The loop runs only while something is visible (events running, a state on or fading); idle = no frames at all. A lasting state
   alone is drawn at 30 frames a second (it moves slowly), a calm seat at 20; events at the display's rate.

   Two canvases, one context and one program each (the same shader, render/shader.mjs uPass): the multiply factor (canvas) and the
   red rim's own colour over it (canvasRed, optional: without it, or when its context fails, the multiply pass alone is drawn).
   The red pass is drawn only while there is red to show (else cleared once and left alone).

   Messages in:  init { canvas, canvasRed?, w, h, prefs } | size { w, h } | prefs { safe, calm, master } | event { kind, strength, tier, minor, focus }
                 states { low (0..1), broken, dying, dead, despair } | clear | manual { on } | tick { t } (manual clock, ms) | probe
   Messages out: ready { link } | fail { why } | active { on } | drawn { t, z } (manual ticks) | probe { ... } */
import { VERT, FRAG } from "./shader.mjs";
import { planEvent, eventLayers, stateLayers, combine, visible, arrival, mergePlans, stepWeight, easeState, STATES, BLOWS } from "../core/envelope.mjs";

/* the passes: { pass, canvas, gl, prog, U, lost, blank } (index 0 = multiply, required; 1 = red, optional) */
const passes = [];
let gl = null, canvas = null, lost = false;              // pass 0's, kept as the loop's "can draw" test
let prefs = { safe: false, calm: false, master: 1 };
const events = [];                                            // { p, at, focus, seed }
const W = Object.fromEntries(STATES.map((s) => [s, 0]));      // linear weights
const T = Object.fromEntries(STATES.map((s) => [s, 0]));      // targets
let manual = false, manualT = 0, raf = 0, lastDraw = -1e9, active = false, frozenT = 0, seedN = 0;
let focus = [0.5, 0.5];
const now = () => (manual ? manualT : performance.now());
const post = (m) => { try { self.postMessage(m); } catch { /* page gone */ } };
const rafFn = self.requestAnimationFrame ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
const cafFn = self.cancelAnimationFrame ? (id) => self.cancelAnimationFrame(id) : (id) => clearTimeout(id);

function build(P) {
  const gl = P.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "low-power" });
  if (!gl) return "no webgl2";
  P.gl = gl;
  const t0 = performance.now();
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  P.prog = prog;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, "aPos");
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const why = `link: ${gl.getProgramInfoLog(prog)} | fs: ${gl.getShaderInfoLog(fs)}`;
    return why;
  }
  gl.deleteShader(vs); gl.deleteShader(fs);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(prog);
  P.U = Object.fromEntries(["uRes", "uTime", "uInk", "uRed", "uMisc", "uOpt", "uPass"].map((k) => [k, gl.getUniformLocation(prog, k)]));
  gl.disable(gl.BLEND);
  /* warm: one draw of a visible look, so the driver's first real frame finds everything compiled and uploaded */
  drawPass(P, combine([stateLayers({ broken: 1 }, 0)]), 0);
  gl.finish?.();
  clearPass(P);
  return { ms: +(performance.now() - t0).toFixed(1) };
}
function clearPass(P) { P.gl.clearColor(0, 0, 0, 0); P.gl.clear(P.gl.COLOR_BUFFER_BIT); P.blank = true; }
function drawPass(P, z, tSec) {
  const { gl, U, canvas } = P;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(U.uRes, canvas.width, canvas.height);
  gl.uniform1f(U.uTime, tSec);
  gl.uniform1f(U.uPass, P.pass);
  gl.uniform4f(U.uInk, z.ink.amp, z.ink.reach, z.ink.cold, z.ink.agit);
  gl.uniform4f(U.uRed, z.red.amp, z.red.reach, z.red.thud, z.red.hot);
  gl.uniform4f(U.uMisc, focus[0], focus[1], z.lids, z.dead);
  gl.uniform4f(U.uOpt, prefs.safe ? 1 : 0, prefs.master, (seedN % 97) * 0.37, prefs.calm ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  P.blank = false;
}
const live = () => passes.filter((P) => P.gl && !P.lost);
/** draw z on every pass (the red pass only while there is red; a blank one is not cleared again), or clear them all (z null) */
function drawZ(z, tSec) {
  for (const P of live()) {
    if (z && (P.pass === 0 || z.red.amp > 0.004)) drawPass(P, z, tSec);
    else if (!P.blank) clearPass(P);
  }
}
const finish = () => { for (const P of live()) P.gl.finish?.(); };
/** make (or remake) the pass; the red one may fail alone (dropped, the multiply pass still draws) */
function setup(P) {
  const r = build(P);
  if (typeof r === "string") { P.gl = null; return r; }
  P.link = r;
  return r;
}

/** the combined layers at time `ms` (and the state weights stepped by dt) */
function layersAt(ms, dt) {
  for (const s of STATES) W[s] = stepWeight(W[s], T[s], dt, prefs.calm);
  const list = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i], t = ms - e.at;
    if (t >= e.p.dur) { events.splice(i, 1); continue; }
    list.push(eventLayers(e.p, t));
  }
  const w = Object.fromEntries(STATES.map((s) => [s, easeState(W[s])]));
  const tSec = prefs.calm ? frozenT : ms / 1000;
  list.push(stateLayers(w, tSec, prefs.calm, prefs.safe));
  /* the newest event's focus leads the red's bias; with none, the bias eases home */
  const e = events[events.length - 1];
  const fx = e ? e.focus : [0.5, 0.5];
  focus = [focus[0] + (fx[0] - focus[0]) * 0.2, focus[1] + (fx[1] - focus[1]) * 0.2];
  return combine(list);
}
const statesBusy = () => STATES.some((s) => W[s] > 0.001 || T[s] > 0);

function frame() {
  raf = 0;
  if (!gl || lost || manual) return;
  const ms = now();
  /* a lasting state alone moves slowly: 30 frames a second; a calm seat 20; events at the display's rate */
  const minGap = prefs.calm ? 48 : events.length ? 0 : 32;
  if (ms - lastDraw >= minGap - 1) {
    const z = layersAt(ms, lastDraw > -1e8 ? Math.min(100, ms - lastDraw) : 16);
    lastDraw = ms;
    drawZ(visible(z) ? z : null, prefs.calm ? frozenT : ms / 1000);
    if (!visible(z) && !events.length && !statesBusy()) { setActive(false); return; }
  }
  raf = rafFn(frame);
}
function setActive(on) { if (active !== on) { active = on; post({ type: "active", on }); } }
function kick() {
  if (!gl || lost) return;
  setActive(true);
  if (manual || raf) return;

  raf = rafFn(frame);
}

function onEvent(m) {
  const p = planEvent({ kind: m.kind, strength: m.strength, tier: m.tier, minor: m.minor, safe: prefs.safe, calm: prefs.calm });
  const at = now() + Math.max(0, m.delay ?? 0);
  const f = Array.isArray(m.focus) ? [Math.min(1, Math.max(0, m.focus[0])), Math.min(1, Math.max(0, m.focus[1]))] : [0.5, 0.5];
  if (BLOWS.includes(p.kind)) {
    const live = events.filter((e) => BLOWS.includes(e.p.kind));
    const { merge } = arrival(live, p, at);
    if (merge >= 0) { live[merge].p = mergePlans(live[merge].p, p); live[merge].focus = f; kick(); return; }
  }
  seedN++;
  events.push({ p, at, focus: f });
  kick();
}

self.onmessage = (ev) => {
  const m = ev.data ?? {};
  try {
    switch (m.type) {
      case "init": {
        if (m.prefs) prefs = { ...prefs, ...m.prefs };
        [m.canvas, m.canvasRed].forEach((cv, pass) => {
          if (!cv) return;
          const P = { pass, canvas: cv, gl: null, prog: null, U: null, lost: false, blank: true };
          cv.width = Math.max(2, m.w | 0); cv.height = Math.max(2, m.h | 0);
          cv.addEventListener?.("contextlost", (e) => { e.preventDefault?.(); P.lost = true; if (pass === 0) { lost = true; if (raf) cafFn(raf); raf = 0; } });
          cv.addEventListener?.("contextrestored", () => {
            P.lost = false;
            const r = setup(P);
            if (pass === 0) { lost = false; gl = P.gl; if (typeof r === "string") post({ type: "fail", why: r }); else kick(); }
          });
          passes.push(P);
        });
        canvas = passes[0].canvas;
        const r = setup(passes[0]);
        if (typeof r === "string") { gl = null; post({ type: "fail", why: r }); break; }
        gl = passes[0].gl;
        const red = passes[1] ? setup(passes[1]) : "no red canvas";
        post({ type: "ready", link: r, red: typeof red === "string" ? red : true });
        break;
      }
      case "size":
        if (!canvas) break;
        for (const P of passes) { P.canvas.width = Math.max(2, m.w | 0); P.canvas.height = Math.max(2, m.h | 0); P.blank = true; }   // a resized canvas is cleared
        if (active) { lastDraw = -1e9; kick(); }
        break;
      case "prefs":
        prefs = { ...prefs, ...m.prefs };
        if (prefs.calm) frozenT = (now() / 1000) % 100;
        if (active || statesBusy()) { lastDraw = -1e9; kick(); }
        break;
      case "event": onEvent(m); break;
      case "states":
        for (const s of STATES) T[s] = m[s] ? (typeof m[s] === "number" ? Math.min(1, Math.max(0, m[s])) : 1) : 0;
        if (m.instant) for (const s of STATES) W[s] = T[s];
        kick();
        break;
      case "clear":
        events.length = 0;
        for (const s of STATES) { W[s] = 0; T[s] = 0; }
        kick();
        break;
      case "manual":
        manual = !!m.on; manualT = 0; lastDraw = -1e9;
        if (manual && raf) { cafFn(raf); raf = 0; }
        break;
      case "tick": {
        if (!manual || !gl) break;
        const dt = Math.max(0, m.t - manualT);
        manualT = m.t;
        const z = layersAt(manualT, dt);
        drawZ(visible(z) ? z : null, prefs.calm ? frozenT : manualT / 1000);
        finish();
        post({ type: "drawn", t: m.t, z });
        break;
      }
      case "probe":
        post({ type: "probe", gl: !!gl, lost, red: !!passes[1]?.gl && !passes[1].lost, active, events: events.length, weights: { ...W }, targets: { ...T }, prefs, size: canvas ? [canvas.width, canvas.height] : null });
        break;
    }
  } catch (err) { post({ type: "fail", why: String(err?.stack ?? err) }); }
};
