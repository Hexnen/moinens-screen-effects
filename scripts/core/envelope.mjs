/* Moinen's Screen Effects: the PURE timing of every effect (no Foundry, no DOM; node tests: dev/tests/envelope.test.mjs).
   Used by the renderer worker (render/worker.mjs: what the shader gets each frame) and by the page (render/overlay.mjs: the map's
   colour drain, a CSS backdrop filter, sampled from the same curves), so both halves of one effect follow one clock.

   An EVENT is a moment (a hit, a critical injury, stress): it starts, peaks, and is gone after `dur` ms.
   A STATE is a condition that lasts (broken, dying, dead, resolve at zero): it fades in and out and breathes while it holds.

   Every effect is layered:
     ink   the darkness that closes in from the edges (smoky, cold for stress, neutral for death); reach = how far in it comes
     red   the pain rim: a crimson edge with veins that grow inward; thud = the inward shove of a blow; hot = the bright front
     drain the map's colour drained (CSS backdrop filter on the page, never Foundry's own canvas)
   Layers of several effects combine by max (amplitude) / deepest reach, so stacking never sums into a flash.

   SAFETY (shared by every caller):
     - a photosensitive seat (Foundry's core.photosensitiveMode): slow attacks (>= SAFE.attack ms), no hot front, no second thud,
       a lower ceiling, red pulled toward a dull brown in the shader, big arrivals at most one per SAFE.gap ms (later ones merge);
     - a calm seat (reduced motion: the OS or the module's own switch): no thud, no growth, no heartbeat motion, frozen noise; an
       event is only a soft fade in and out of its look;
     - normal seats: big arrivals at most two a second (GAP), heartbeats at most ~1.7 Hz, no full-screen white, never a strobe. */

export const GAP = 500;                    // ms between two big arrivals on one seat (merge inside it)
export const SAFE = { gap: 1000, attack: 320, ceiling: 0.7 };
export const CALM = { attack: 280, release: 900 };
export const KINDS = ["hit", "crit", "stress"];
export const STATES = ["broken", "dying", "dead", "despair"];
export const STATE_FADE = { in: 1400, out: 1600 };   // ms a state takes to come in / go away

export const clamp01 = (v) => (v > 1 ? 1 : v < 0 || !(v === v) ? 0 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
/** a bump 0 -> 1 -> 0 over [0, w] ms (half sine) */
const bump = (t, w) => (t <= 0 || t >= w ? 0 : Math.sin(Math.PI * t / w));

/** Critical injury tiers (Invincible's table, book "Critical Injuries"): 1 torn suit, 2-6 hurt, 7-9 grave, 10-11 lethal unless
    stabilized, 12+ dead. Other systems may hand a tier directly. */
export const TIERS = ["scratch", "wound", "grave", "lethal", "fatal"];
export const tierOfRoll = (n) => (!Number.isFinite(n) ? "wound" : n <= 1 ? "scratch" : n <= 6 ? "wound" : n <= 9 ? "grave" : n <= 11 ? "lethal" : "fatal");
const TIER_K = { scratch: 0.35, wound: 0.62, grave: 0.8, lethal: 0.92, fatal: 1 };
export const tierK = (tier) => TIER_K[tier] ?? TIER_K.wound;

/** How strong a loss reads, 0..1: a scratch still shows (floor), a third of the bar is already big, the whole bar is the most. */
export function lossStrength(loss, max, prev = max) {
  if (!(loss > 0)) return 0;
  const m = max > 0 ? max : Math.max(prev, loss, 1);
  const frac = Math.max(loss / m, prev > 0 ? 0.5 * loss / prev : 0);
  return clamp01(0.22 + 0.78 * Math.sqrt(clamp01(frac * 1.25)));
}

/** The plan of one event: what it needs from the clock. `o` = { kind, strength 0..1, tier, safe, calm } */
export function planEvent(o) {
  const kind = KINDS.includes(o?.kind) ? o.kind : "hit";
  const safe = !!o?.safe, calm = !!o?.calm;
  let s = clamp01(o?.strength ?? 0.5);
  const tier = kind === "crit" ? (TIERS.includes(o?.tier) ? o.tier : "wound") : null;
  if (kind === "crit") s = Math.max(s, tierK(tier));
  const k = tier ? TIERS.indexOf(tier) / 4 : 0;
  const dur = kind === "hit" ? 1100 + 1300 * s : kind === "stress" ? 1700 + 1300 * s : 2600 + 1800 * k;
  const attack = calm ? CALM.attack : safe ? SAFE.attack : kind === "stress" ? 260 : 70;
  const peak = Math.min(safe ? SAFE.ceiling : 1, kind === "stress" ? 0.4 + 0.55 * s : 0.45 + 0.55 * s);
  /* the heart's thuds (ms after the start, relative weight): one for a hit, a double beat for a big one or a crit, a ringing four
     for a lethal crit; none on calm seats, only the first on photosensitive ones */
  let thuds = kind === "stress" ? [] : [[0, 1]];
  if (kind === "hit" && s > 0.55) thuds.push([430, 0.6]);
  if (kind === "crit") thuds = tier === "scratch" ? [[0, 0.8]] : [[0, 1], [420, 0.75], ...(k >= 0.75 ? [[1150, 0.55], [1560, 0.4]] : [])];
  if (calm) thuds = [];
  else if (safe) thuds = thuds.slice(0, 1).map(([at, w]) => [at, w * 0.5]);
  return { kind, tier, s, dur, attack, peak, thuds, safe, calm, hold: kind === "crit" ? 500 + 700 * k : 120 + 220 * s };
}

/** amplitude 0..1 of plan p at t ms (rise, hold, fall to 0 at dur) */
export function ampAt(p, t) {
  if (t < 0 || t >= p.dur) return 0;
  /* a photosensitive or calm seat rises on a smooth S (no steep first frames), a normal seat strikes (fast start) */
  if (t < p.attack) return p.peak * (p.safe || p.calm ? smooth(0, 1, t / p.attack) : easeOut(t / p.attack));
  const fallFrom = p.attack + p.hold;
  if (t < fallFrom) return p.peak;
  const x = (t - fallFrom) / Math.max(1, p.dur - fallFrom);
  return p.peak * Math.pow(1 - clamp01(x), 2.2);
}
function thudAt(p, t) {
  let v = 0;
  for (const [at, w] of p.thuds) v = Math.max(v, w * bump(t - at, p.safe ? 520 : 230));
  return v;
}

/** The layers of one event at t ms: { red:{amp,reach,thud,hot}, ink:{amp,reach,cold,agit}, drain } (all 0..1; reach 0 = only the
    rim, 1 = deep in) */
export function eventLayers(p, t) {
  const a = ampAt(p, t), z = { red: { amp: 0, reach: 0, thud: 0, hot: 0 }, ink: { amp: 0, reach: 0, cold: 0, agit: 0 }, drain: 0 };
  if (a <= 0) return z;
  const grow = p.calm ? 1 : easeOut(t / (p.kind === "crit" ? 650 : 480));
  const th = thudAt(p, t), q = a / Math.max(p.peak, 1e-3);
  if (p.kind === "stress") {
    /* the dark pulls in like a breath held (tunnel), overshoots a little, settles back out as it fades */
    const pull = p.calm ? 0 : 0.18 * bump(t - 60, 900) * p.s;
    z.ink = { amp: a, reach: clamp01((0.32 + 0.42 * p.s) * (p.calm ? 1 : easeOut(t / 520)) * (0.55 + 0.45 * q) + pull), cold: 1, agit: clamp01(0.4 + 0.6 * p.s) * q };
    z.drain = 0.3 * p.s * q;
    return z;
  }
  const crit = p.kind === "crit", k = crit ? TIERS.indexOf(p.tier) / 4 : 0;
  /* the rim keeps its strength while it RETREATS to the border (reach falls faster than amp): the tail is a thin dark edge going
     out, never a thin pale wash over the whole view */
  z.red = {
    amp: clamp01((p.safe ? a : Math.pow(a / Math.max(p.peak, 1e-3), 0.55) * p.peak) * (crit ? 1 : 0.92) + 0.25 * th * p.s),
    reach: clamp01((crit ? 0.45 + 0.5 * k : 0.22 + 0.5 * p.s) * grow * Math.pow(q, 1.3)),
    thud: th,
    hot: p.safe || p.calm ? 0 : th * (crit ? 0.9 : 0.55 + 0.4 * p.s)
  };
  /* pain dims the sight: a little ink for a hit, a shock tunnel for a crit (a lethal one closes in deep) */
  z.ink = crit
    ? { amp: clamp01(a * (0.45 + 0.4 * k)), reach: clamp01((0.25 + 0.4 * k) * (p.calm ? 1 : easeOut(t / 300)) * q + 0.08 * th), cold: 0, agit: 0.5 * q }
    : { amp: clamp01(a * 0.35 * p.s), reach: 0.12 * p.s * q, cold: 0, agit: 0.3 * q };
  z.drain = crit ? (0.35 + 0.6 * k) * q : 0.3 * p.s * q;
  return z;
}

/** Heartbeat, 0..1 (a strong and a weaker beat per period). `period` s; pure function of time t (s). */
export function beat(t, period) {
  const ph = ((t % period) + period) % period / period;
  return Math.exp(-Math.pow((ph - 0.06) / 0.035, 2)) + 0.55 * Math.exp(-Math.pow((ph - 0.24) / 0.045, 2));
}
/** A dying heart: a faster, uneven beat that skips every few periods (deterministic from t). */
export function dyingBeat(t) {
  const period = 0.92, n = Math.floor(t / period);
  const skip = (n * 2654435761 >>> 0) % 5 === 0;           // one beat in five is missed
  return skip ? 0.15 * beat(t, period) : beat(t + 0.07 * Math.sin(n * 1.7), period);
}

/** The look of the lasting states at full strength, before breathing. */
export const STATE_LOOK = {
  broken: { ink: { amp: 0.8, reach: 0.5, cold: 0.1, agit: 0.25 }, red: { amp: 0.42, reach: 0.38 }, drain: 0.6, lids: 0.14, beatGain: 0.3, period: 1.45 },
  dying: { ink: { amp: 0.86, reach: 0.56, cold: 0, agit: 0.35 }, red: { amp: 0.6, reach: 0.5 }, drain: 0.72, lids: 0.22, beatGain: 0.4, period: 0.92 },
  dead: { ink: { amp: 0.92, reach: 0.64, cold: 0.05, agit: 0.08 }, red: { amp: 0, reach: 0 }, drain: 1, lids: 0.32, beatGain: 0, period: 0 },
  despair: { ink: { amp: 0.85, reach: 0.52, cold: 1, agit: 0.45 }, red: { amp: 0, reach: 0 }, drain: 0.32, lids: 0, beatGain: 0, period: 0 }
};

/** A state's linear weight moved toward its target over dt ms (in over STATE_FADE.in, out over STATE_FADE.out; calm: 500 ms each).
    The renderer keeps the linear weight and draws its eased value (easeState), so a state glides in and out. */
export function stepWeight(w, target, dt, calm = false) {
  const span = calm ? 500 : target > w ? STATE_FADE.in : STATE_FADE.out;
  const step = Math.max(0, dt) / span;
  return target > w ? Math.min(target, w + step) : Math.max(target, w - step);
}
export const easeState = (w) => smooth(0, 1, w);

/** The layers of the lasting states at t (s) with weights w = { broken, dying, dead, despair } (0..1). */
export function stateLayers(w, t, calm = false, safe = false) {
  const z = { red: { amp: 0, reach: 0, thud: 0, hot: 0 }, ink: { amp: 0, reach: 0, cold: 0, agit: 0 }, drain: 0, lids: 0, dead: 0 };
  let coldW = 0, inkW = 0;
  for (const id of STATES) {
    const k = clamp01(w?.[id] ?? 0);
    if (k <= 0) continue;
    const L = STATE_LOOK[id];
    let breath = 0, b = 0;
    if (!calm) {
      if (id === "despair") breath = 0.05 * Math.sin(t * 2 * Math.PI / 5.5);
      if (id === "broken") { b = beat(t, L.period); breath = 0.03 * Math.sin(t * 2 * Math.PI / 4.2); }
      if (id === "dying") { b = dyingBeat(t); breath = 0.02 * Math.sin(t * 2 * Math.PI / 3.1); }
    }
    const g = safe ? 0.4 : 1;
    const inkAmp = k * L.ink.amp;
    z.ink.amp = Math.max(z.ink.amp, inkAmp);
    z.ink.reach = Math.max(z.ink.reach, k * clamp01(L.ink.reach + breath + 0.03 * b * g));
    z.ink.agit = Math.max(z.ink.agit, k * L.ink.agit);
    coldW += inkAmp * L.ink.cold; inkW += inkAmp;
    z.red.amp = Math.max(z.red.amp, k * clamp01(L.red.amp + L.beatGain * b * g));
    z.red.reach = Math.max(z.red.reach, k * clamp01(L.red.reach + 0.1 * b * g));
    z.drain = Math.max(z.drain, k * L.drain);
    /* the lids: a slow heavy blink while dying (every ~6 s), else a still droop */
    let lids = L.lids;
    if (id === "dying" && !calm) lids += 0.22 * Math.pow(Math.max(0, Math.sin(t * 2 * Math.PI / 6.3)), 12);
    z.lids = Math.max(z.lids, k * lids);
    if (id === "dead") z.dead = Math.max(z.dead, k);
  }
  z.ink.cold = inkW > 0 ? coldW / inkW : 0;
  return z;
}

/** Combine layer sets (events and states): max amplitude, deepest reach; cold weighted by ink amplitude. */
export function combine(list) {
  const z = { red: { amp: 0, reach: 0, thud: 0, hot: 0 }, ink: { amp: 0, reach: 0, cold: 0, agit: 0 }, drain: 0, lids: 0, dead: 0 };
  let coldW = 0, inkW = 0;
  for (const L of list) {
    if (!L) continue;
    for (const k of ["amp", "reach", "thud", "hot"]) z.red[k] = Math.max(z.red[k], L.red?.[k] ?? 0);
    for (const k of ["amp", "reach", "agit"]) z.ink[k] = Math.max(z.ink[k], L.ink?.[k] ?? 0);
    coldW += (L.ink?.amp ?? 0) * (L.ink?.cold ?? 0); inkW += L.ink?.amp ?? 0;
    z.drain = Math.max(z.drain, L.drain ?? 0);
    z.lids = Math.max(z.lids, L.lids ?? 0);
    z.dead = Math.max(z.dead, L.dead ?? 0);
  }
  z.ink.cold = inkW > 0 ? coldW / inkW : 0;
  return z;
}

/** Is anything of z visible (above the dither floor)? */
export const visible = (z) => z.red.amp > 0.004 || z.ink.amp > 0.004 || z.drain > 0.004 || z.lids > 0.004;

/**
 * The seat's arrival rule: may a new event of plan `p` arrive at `now`, or does it merge into the live one?
 * `live` = [{ p, at }] events still running. Returns { merge: index | -1 }. Inside the gap a new event merges into the newest live
 * one (that one is upgraded: strength max, a crit wins over a hit), so no seat ever gets more than one big arrival per gap.
 */
export function arrival(live, p, now) {
  const gap = p.safe ? SAFE.gap : GAP;
  let best = -1;
  for (let i = 0; i < live.length; i++) if (now - live[i].at < gap && (best < 0 || live[i].at > live[best].at)) best = i;
  return { merge: best };
}
/** The merged plan of an old live plan and a new one (strength max; crit > hit > stress for the kind; the longer tier wins). */
export function mergePlans(a, b) {
  const rank = { stress: 0, hit: 1, crit: 2 };
  const kind = rank[b.kind] > rank[a.kind] ? b.kind : a.kind;
  const tier = [a.tier, b.tier].filter(Boolean).sort((x, y) => TIERS.indexOf(y) - TIERS.indexOf(x))[0];
  return planEvent({ kind, tier, strength: Math.max(a.s, b.s), safe: a.safe || b.safe, calm: a.calm || b.calm });
}

/** Keyframes of the drain (0..1) of plan p, for a Web Animation on the page: [{ offset, value }] (n samples). */
export function drainKeys(p, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = p.dur * i / n;
    out.push({ offset: i / n, value: +eventLayers(p, t).drain.toFixed(4) });
  }
  return out;
}
