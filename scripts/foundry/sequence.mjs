/* Moinen's Screen Effects: WHEN a moment lands. Our other modules take the screen at the instant of a blow, so the screen effect comes
   right after them instead of fighting them (owner, 2026-12-06):
     1. Invincible Plus Ultra's token reaction (when that module is on and its reactions are on): it announces the blow on every seat
        with the hook "invincible-plus-ultra.tokenReact" { phase: "hit", at, ids: [token ids] } just before it letters the blow;
        a moment of one of those tokens waits for it (at most REACT_WAIT ms: a reaction that does not come, e.g. not shown on this
        seat, does not hold the effect back longer than that);
     2. an impact frame of LETR (globalThis.MoinenLetters, moinen-maps / plus-ultra) playing on this page: its full-screen drawings
        are the blow; the effect lands as they end (polled every POLL ms, at most IMPACT_WAIT ms), so the vignette reads as the blow's
        after-image.
   Only public hooks and APIs of those modules are used; without them a moment lands at once (after moments.mjs's short QUIET). */
import { LOG } from "../consts.mjs";

const PU = "invincible-plus-ultra";
export const REACT_HOOK = `${PU}.tokenReact`;
export const REACT_WAIT = 3200;       // the same wait plus-ultra's own screen blood uses for its blow
export const IMPACT_WAIT = 1500;
export const POLL = 40;
export const REACT_EARLY = 150;       // a blow's reaction may come up to this long before the moment began gathering (its own change hook)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createSequencer({ enabled = () => true } = {}) {
  const waiters = new Set();            // { ids: Set, resolve, timer }
  const recent = new Map();             // token id -> performance.now() of its last "hit" reaction on this seat
  let letters = null, asked = false;
  Hooks.on(REACT_HOOK, (d) => {
    try {
      if (d?.phase !== "hit" || !Array.isArray(d.ids)) return;
      /* remembered: a moment that gathers its halves (QUIET) may start waiting AFTER the reaction already came (a crit, a Resolve drop) */
      const t = performance.now();
      for (const id of d.ids) recent.set(id, t);
      for (const [id, at] of recent) if (t - at > REACT_WAIT) recent.delete(id);
      for (const w of [...waiters]) if (d.ids.some((id) => w.ids.has(id))) { clearTimeout(w.timer); waiters.delete(w); w.resolve("react"); }
    } catch (err) { console.warn(LOG, err); }
  });
  const reactionsOn = () => {
    try { return !!game.modules.get(PU)?.active && game.settings.settings.has(`${PU}.tokenReactEnabled`) && game.settings.get(PU, "tokenReactEnabled") !== false; }
    catch { return false; }
  };
  function engine() {
    if (!asked) {
      asked = true;
      try { Promise.resolve(globalThis.MoinenLetters?.engine?.()).then((L) => { letters = L ?? null; }).catch(() => {}); } catch { /* none */ }
    }
    return letters;
  }
  const impactBusy = () => { try { return !!engine()?.impact?.busy; } catch { return false; } };
  function waitReact(tokenIds, since) {
    if (Number.isFinite(since) && tokenIds.some((id) => recent.get(id) >= since - REACT_EARLY)) return Promise.resolve("react");
    return new Promise((resolve) => {
      const w = { ids: new Set(tokenIds), resolve };
      w.timer = setTimeout(() => { waiters.delete(w); resolve("timeout"); }, REACT_WAIT);
      waiters.add(w);
    });
  }
  return {
    /** resolves when the blow of these tokens has been shown here (since = performance.now() when the moment began): -> { react, impactMs } */
    async afterBlow(tokenIds = [], since = NaN) {
      const out = { react: null, impactMs: 0 };
      if (!enabled()) return out;
      if (tokenIds.length && reactionsOn()) out.react = await waitReact(tokenIds, since);
      /* the impact frame starts right after the reaction's hook: look a beat later */
      await sleep(out.react === "react" ? 60 : 0);
      const t0 = performance.now();
      while (impactBusy() && performance.now() - t0 < IMPACT_WAIT) await sleep(POLL);
      out.impactMs = Math.round(performance.now() - t0);
      return out;
    },
    warm: engine,
    get pending() { return waiters.size; }
  };
}
