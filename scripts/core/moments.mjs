/* Moinen's Screen Effects: from stat changes to MOMENTS (PURE logic, clock and timers injected; node tests: dev/tests/moments.test.mjs).
   One blow often arrives as several document changes: Health first, then (Invincible) the critical injury item a moment later, and
   Health and Resolve may drop together. A moment gathers what happens to one character inside QUIET ms, then waits for its gate (the
   Foundry side: the token reaction's blow and an impact frame, see foundry/sequence.mjs), and plays as ONE effect:
     a crit (if an injury came)  >  a hit (Health dropped)       and, beside it, stress (Resolve dropped: a different layer).
   A crit that comes after its moment already played (within CRIT_LATE ms) plays as a follow-up wave.
   A Resolve drop that was CHOSEN (pushing a roll, a power's stress cost; book "Pushing Your Roll", "Stress") plays as `push`, a lighter
   look than stress taken: the caller's `spend(key, { at, by })` says so when the moment fires (chosenSpend below is the rule). */
import { TIERS } from "./envelope.mjs";

export const QUIET = 220;          // ms a moment waits for its other halves
export const CRIT_LATE = 2500;     // ms after a played hit in which a late injury still belongs to it
/** a roll message of the character, by the same user who lowered its Resolve, within this window marks the drop as chosen: the
    system writes a push's stress right after the pushed roll's message goes (chatLog #pushRoll, #acceptRoll), a power's cost after
    the roll's dice have landed (roll-dialog, up to a few seconds of Dice So Nice later) */
export const SPEND = { before: 10000, after: 3000 };

/**
 * Was this Resolve drop a CHOSEN spend? rolls = [{ at, user }] roll chat messages of the character (created, updated or deleted);
 * drop = { at, by (user id who wrote the drop) }. A drop by another user (the GM writing stress into a player's sheet) is never one.
 */
export function chosenSpend(rolls, drop, win = SPEND) {
  if (!drop?.by || !Number.isFinite(drop.at)) return false;
  return (rolls ?? []).some((r) => r?.user === drop.by && r.at >= drop.at - win.before && r.at <= drop.at + win.after);
}

const worse = (a, b) => (!a ? b : !b ? a : TIERS.indexOf(b) > TIERS.indexOf(a) ? b : a);

export function createMoments({ now, setTimer, clearTimer, gate = async () => {}, play, spend = () => false, quiet = QUIET, critLate = CRIT_LATE }) {
  const pending = new Map();       // key -> moment
  const played = new Map();        // key -> { at, crit }
  const fresh = (key, meta) => ({ key, meta: meta ?? null, hit: 0, minor: null, stress: 0, stressAt: null, stressBy: null, crit: null, from: null, to: null, max: null, timer: null, settling: false, t0: now() });

  function arm(m) {
    if (m.settling) return;
    clearTimer(m.timer);
    m.timer = setTimer(() => settle(m.key), quiet);
  }
  function settle(key) {
    const m = pending.get(key);
    if (!m || m.settling) return;
    m.settling = true;
    Promise.resolve().then(() => gate(m)).catch(() => {}).then(() => fire(key));
  }
  function fire(key) {
    const m = pending.get(key);
    if (!m) return;
    pending.delete(key);
    clearTimer(m.timer);
    const out = [];
    if (m.crit) out.push({ key, kind: "crit", tier: m.crit, strength: Math.max(m.hit, 0.6), meta: m.meta, to: m.to, max: m.max });
    else if (m.hit > 0) out.push({ key, kind: "hit", strength: m.hit, minor: !!m.minor, meta: m.meta, to: m.to, max: m.max });
    if (m.stress > 0) {
      let chosen = false;
      try { chosen = !!spend(key, { at: m.stressAt, by: m.stressBy }); } catch { /* stress */ }
      out.push({ key, kind: chosen ? "push" : "stress", strength: m.stress, meta: m.meta });
    }
    if (m.crit || m.hit > 0) played.set(key, { at: now(), crit: !!m.crit });
    if (out.length) play(out);
  }

  return {
    /** a stat dropped: stat "health" | "resolve", strength 0..1 (the preset's), from/to/max for the record, by = the user who wrote it,
        minor = the preset's quieter hit (a minion group); a moment is minor only while every Health drop in it is */
    drop(key, { stat, strength, from = null, to = null, max = null, meta = null, by = null, minor = false }) {
      let m = pending.get(key);
      if (!m) { m = fresh(key, meta); pending.set(key, m); }
      if (meta) m.meta = meta;
      if (stat === "resolve") { m.stress = Math.max(m.stress, strength); m.stressAt ??= now(); m.stressBy ??= by; }
      else { m.hit = Math.max(m.hit, strength); m.minor = (m.minor ?? true) && !!minor; m.from ??= from; m.to = to; m.max = max; }
      arm(m);
    },
    /** a critical injury came (tier from TIERS) */
    crit(key, tier, meta = null) {
      const m = pending.get(key);
      if (m) { m.crit = worse(m.crit, tier); if (meta) m.meta = meta; arm(m); return "joined"; }
      const p = played.get(key);
      if (p && !p.crit && now() - p.at < critLate) {
        played.set(key, { at: now(), crit: true });
        play([{ key, kind: "crit", tier, strength: 0.6, meta, followUp: true }]);
        return "followUp";
      }
      const n = fresh(key, meta);
      n.crit = tier;
      pending.set(key, n);
      arm(n);
      return "new";
    },
    /** is a moment of this character still on its way (its lasting state waits for it, so the blow lands first)? */
    waiting: (key) => pending.has(key),
    clear() { for (const m of pending.values()) clearTimer(m.timer); pending.clear(); played.clear(); },
    size: () => pending.size
  };
}
