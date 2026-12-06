import { t, ok, eq } from "./_t.mjs";
import * as E from "../../scripts/core/envelope.mjs";

t("lossStrength: none for no loss, floor for a scratch, 1 for the whole bar", () => {
  eq(E.lossStrength(0, 8), 0);
  ok(E.lossStrength(1, 20) >= 0.22 && E.lossStrength(1, 20) < 0.5);
  eq(E.lossStrength(8, 8), 1);
  ok(E.lossStrength(4, 8) > E.lossStrength(2, 8), "monotonic");
});
t("tierOfRoll follows the book's table", () => {
  eq([1, 2, 6, 7, 9, 10, 11, 12, 13, 20].map(E.tierOfRoll), ["scratch", "wound", "wound", "grave", "grave", "lethal", "lethal", "fatal", "fatal", "fatal"]);
  eq(E.tierOfRoll(NaN), "wound");
});
t("an event starts at 0, peaks, ends at 0 by dur", () => {
  for (const kind of E.KINDS) for (const s of [0.2, 0.6, 1]) {
    const p = E.planEvent({ kind, strength: s, tier: "grave" });
    eq(E.ampAt(p, -1), 0); eq(E.ampAt(p, p.dur), 0);
    ok(E.ampAt(p, p.attack + 1) > (kind === "push" ? 0.2 : 0.3), `${kind} peaks`);
    ok(E.ampAt(p, p.dur - 30) < 0.05, `${kind} fades out`);
  }
});
t("stronger losses last longer and peak higher", () => {
  const a = E.planEvent({ kind: "hit", strength: 0.2 }), b = E.planEvent({ kind: "hit", strength: 0.9 });
  ok(b.dur > a.dur && b.peak > a.peak);
});
t("crit tiers order duration", () => {
  const d = E.TIERS.map((tier) => E.planEvent({ kind: "crit", tier }).dur);
  for (let i = 1; i < d.length; i++) ok(d[i] >= d[i - 1]);
});
t("photosensitive: slow attack, one weak thud, a lower ceiling, no hot front", () => {
  const p = E.planEvent({ kind: "crit", tier: "lethal", safe: true });
  ok(p.attack >= E.SAFE.attack); ok(p.thuds.length <= 1); ok(p.peak <= E.SAFE.ceiling + 1e-9);
  for (let t = 0; t < p.dur; t += 16) eq(E.eventLayers(p, t).red.hot, 0);
});
t("photosensitive: no layer jumps more than a slow fade between two 60 Hz frames", () => {
  for (const kind of E.KINDS) {
    const p = E.planEvent({ kind, strength: 1, tier: "fatal", safe: true });
    let prev = E.eventLayers(p, 0);
    for (let t = 16; t < p.dur; t += 16) {
      const z = E.eventLayers(p, t);
      ok(Math.abs(z.red.amp - prev.red.amp) < 0.09 && Math.abs(z.ink.amp - prev.ink.amp) < 0.09, `${kind} at ${t}`);
      prev = z;
    }
  }
});
t("calm: no thuds, no growth (reach is whole at once), only fades", () => {
  const p = E.planEvent({ kind: "hit", strength: 0.9, calm: true });
  eq(p.thuds, []);
  for (let t = 0; t < p.dur; t += 20) { const z = E.eventLayers(p, t); eq(z.red.thud, 0); eq(z.red.hot, 0); }
});
t("normal seats: heart thuds at most ~2.5 a second (no strobe)", () => {
  const p = E.planEvent({ kind: "crit", tier: "lethal" });
  const at = p.thuds.map(([a]) => a);
  for (let i = 1; i < at.length; i++) ok(at[i] - at[i - 1] >= 380, "thud gap");
});
t("arrival: a second blow inside GAP merges, after it arrives", () => {
  const p = E.planEvent({ kind: "hit", strength: 0.5 });
  eq(E.arrival([{ p, at: 0 }], p, 200).merge, 0);
  eq(E.arrival([{ p, at: 0 }], p, E.GAP + 1).merge, -1);
  const ps = E.planEvent({ kind: "hit", safe: true });
  eq(E.arrival([{ p: ps, at: 0 }], ps, 800).merge, 0, "photosensitive gap is longer");
});
t("mergePlans: crit wins, strength max, worst tier", () => {
  const m = E.mergePlans(E.planEvent({ kind: "hit", strength: 0.9 }), E.planEvent({ kind: "crit", tier: "wound", strength: 0.3 }));
  eq(m.kind, "crit"); ok(m.s >= 0.9);
  eq(E.mergePlans(E.planEvent({ kind: "crit", tier: "lethal" }), E.planEvent({ kind: "crit", tier: "wound" })).tier, "lethal");
});
t("states: weights glide in and out, calm faster", () => {
  let w = 0; for (let i = 0; i < 10; i++) w = E.stepWeight(w, 1, 100);
  ok(w > 0.6 && w < 0.8, `in after 1 s: ${w}`);
  for (let i = 0; i < 30; i++) w = E.stepWeight(w, 1, 100);
  eq(w, 1);
  let c = 0; for (let i = 0; i < 5; i++) c = E.stepWeight(c, 1, 100, true);
  eq(c, 1);
});
t("states: dead drains all colour, despair is cold, dying beats", () => {
  const d = E.stateLayers({ dead: 1 }, 3), s = E.stateLayers({ despair: 1 }, 3);
  eq(d.drain, 1); eq(d.dead, 1); eq(d.red.amp, 0);
  eq(s.ink.cold, 1); eq(s.red.amp, 0);
  const amps = []; for (let t = 0; t < 3; t += 0.05) amps.push(E.stateLayers({ dying: 1 }, t).red.amp);
  ok(Math.max(...amps) - Math.min(...amps) > 0.2, "dying heart moves the rim");
});
t("states: calm and safe calm the heartbeat", () => {
  const amps = (calm, safe) => { const a = []; for (let t = 0; t < 3; t += 0.05) a.push(E.stateLayers({ dying: 1 }, t, calm, safe).red.amp); return Math.max(...a) - Math.min(...a); };
  eq(amps(true, false), 0);
  ok(amps(false, true) < amps(false, false));
});
t("heartbeats stay under 2 Hz", () => {
  ok(E.STATE_LOOK.broken.period >= 0.5 && E.STATE_LOOK.dying.period >= 0.5);
});
t("combine: max amplitude, deepest reach, cold by ink weight", () => {
  const z = E.combine([{ ink: { amp: 0.2, reach: 0.9, cold: 1 }, red: { amp: 0.1 } }, { ink: { amp: 0.8, reach: 0.1, cold: 0 }, red: { amp: 0.5 }, drain: 0.4 }]);
  eq(z.ink.amp, 0.8); eq(z.ink.reach, 0.9); eq(z.red.amp, 0.5); eq(z.drain, 0.4); ok(z.ink.cold > 0.15 && z.ink.cold < 0.25);
  ok(!E.visible(E.combine([])));
});
t("drainKeys: start and end at 0, offsets 0..1", () => {
  const k = E.drainKeys(E.planEvent({ kind: "crit", tier: "grave" }));
  eq(k[0].offset, 0); eq(k.at(-1).offset, 1); eq(k.at(-1).value, 0);
  ok(Math.max(...k.map((x) => x.value)) > 0.3);
});
