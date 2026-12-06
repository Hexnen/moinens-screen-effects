// The owner's decisions of 2026-12-06 (dev/design.md "Owner decisions"): pushing, low-Health heartbeat, the GM's controlled tokens,
// quieter minions, vehicles out, no injury name, the single hit and the waits unchanged, the hit's red visible on dark maps.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { t, ta, ok, eq, near } from "./_t.mjs";
import * as E from "../../scripts/core/envelope.mjs";
import { createMoments, chosenSpend, SPEND, QUIET, CRIT_LATE } from "../../scripts/core/moments.mjs";
import { seesMoment, wornBy } from "../../scripts/core/audience.mjs";
import { invincible, MINION, minionStrength } from "../../scripts/presets/invincible.mjs";
import { hitpoints } from "../../scripts/presets/hitpoints.mjs";
import { REACT_WAIT, IMPACT_WAIT, POLL, REACT_EARLY } from "../../scripts/foundry/sequence.mjs";
import { RED_OVER, FRAG } from "../../scripts/render/shader.mjs";

const MOD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => fs.readFileSync(path.join(MOD, p), "utf8");
const span = (kind, o = {}) => { const p = E.planEvent({ kind, strength: 0.6, ...o }); let reach = 0, amp = 0, drain = 0; for (let x = 0; x < p.dur; x += 10) { const z = E.eventLayers(p, x); reach = Math.max(reach, z.ink.reach); amp = Math.max(amp, z.ink.amp); drain = Math.max(drain, z.drain); } return { p, reach, amp, drain }; };

/* ---------------- 1. pushing: a lighter look than stress ---------------- */
t("push: lighter than stress taken (peak, reach, length, drain), same cold pull, no thud", () => {
  for (const s of [0.25, 0.6, 1]) {
    const a = span("push", { strength: s }), b = span("stress", { strength: s });
    ok(a.p.peak < b.p.peak && a.reach < b.reach && a.p.dur < b.p.dur && a.drain < b.drain, `s ${s}`);
    eq(a.p.thuds, []);
    eq(E.eventLayers(a.p, 300).ink.cold, 1);
    eq(E.eventLayers(a.p, 300).red.amp, 0, "no red");
  }
});
t("push: photosensitive and reduced-motion rules hold (slow attack, ceiling, no overshoot when calm)", () => {
  const s = E.planEvent({ kind: "push", strength: 1, safe: true });
  ok(s.attack >= E.SAFE.attack && s.peak <= E.SAFE.ceiling + 1e-9);
  const c = E.planEvent({ kind: "push", strength: 1, calm: true });
  eq(c.attack, E.CALM.attack);
  const r = []; for (let x = c.attack + 1; x < c.attack + c.hold; x += 20) r.push(E.eventLayers(c, x).ink.reach);
  ok(Math.max(...r) - Math.min(...r) < 1e-9, "calm: no pull overshoot while it holds");
});
t("push is not a blow: never merges with hits, never drains the page", () => {
  ok(!E.BLOWS.includes("push") && !E.BLOWS.includes("stress"));
  eq(E.mergePlans(E.planEvent({ kind: "push" }), E.planEvent({ kind: "stress" })).kind, "stress");
});
t("chosenSpend: the same user's roll message of the character around the drop; never another user's", () => {
  const rolls = [{ at: 1000, user: "p1" }];
  ok(chosenSpend(rolls, { at: 1000 + SPEND.before - 1, by: "p1" }), "a power's cost after the dice landed");
  ok(chosenSpend(rolls, { at: 1000 - SPEND.after + 1, by: "p1" }), "a pushed roll's message right after its stress");
  ok(!chosenSpend(rolls, { at: 1200, by: "gm" }), "the GM writing stress into the sheet is stress taken");
  ok(!chosenSpend(rolls, { at: 1000 + SPEND.before + 1, by: "p1" }), "too long after");
  ok(!chosenSpend([], { at: 5, by: "p1" })); ok(!chosenSpend(rolls, { at: 1000, by: null }));
});
function clock() {
  let now = 0, id = 0; const timers = new Map();
  return {
    now: () => now, setTimer: (f, ms) => { timers.set(++id, { f, at: now + ms }); return id; }, clearTimer: (i) => timers.delete(i),
    async run(ms) { const end = now + ms; for (;;) { const due = [...timers.entries()].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; timers.delete(due[0]); now = due[1].at; due[1].f(); await new Promise((r) => setTimeout(r, 0)); } now = end; await new Promise((r) => setTimeout(r, 0)); }
  };
}
await ta("moments: a Resolve drop plays push when spend() says so, with the drop's time and user", async () => {
  const c = clock(), out = [], asked = [];
  const m = createMoments({ ...c, play: (l) => out.push(...l), spend: (key, d) => { asked.push(d); return d.by === "p1"; } });
  await c.run(100);
  m.drop("a", { stat: "resolve", strength: 0.5, by: "p1" }); m.drop("b", { stat: "resolve", strength: 0.5, by: "gm" });
  await c.run(QUIET + 5);
  eq(out.map((e) => `${e.key}:${e.kind}`).sort(), ["a:push", "b:stress"]);
  eq(asked.find((d) => d.by === "p1").at, 100);
});

/* ---------------- 2. heartbeat at low Health ---------------- */
t("lowLevel: nothing above the threshold or at 0 (broken), builds to 1 at the last point", () => {
  for (const max of [3, 5, 6, 8, 10]) {
    eq(E.lowLevel(max, max), 0); eq(E.lowLevel(0, max), 0);
    eq(E.lowLevel(1, max), 1, `last point of ${max}`);
    let prev = 1; for (let v = 1; v <= max; v++) { const l = E.lowLevel(v, max); ok(l <= prev + 1e-9, "builds as Health falls"); if (l > 0) ok(l >= E.LOW.floor - 1e-9, "a first beat is visible"); prev = l; }
    for (let v = 1; v <= max; v++) if (v / max > E.LOW.start) eq(E.lowLevel(v, max), 0);
  }
  eq(E.lowLevel(1, 0), 0, "no bar");
});
t("low: a subtle beat (weaker than broken), under 2 Hz, frozen when calm, softer when photosensitive", () => {
  const rng = (w, calm = false, safe = false) => { const a = []; for (let x = 0; x < 4; x += 0.02) a.push(E.stateLayers(w, x, calm, safe).red.amp); return [Math.min(...a), Math.max(...a)]; };
  const [lo, hi] = rng({ low: 1 });
  ok(hi - lo > 0.1, "it beats");
  ok(hi < rng({ broken: 1 })[1], "weaker than broken");
  ok(1 / E.STATE_LOOK.low.period < 2);
  const [cl, ch] = rng({ low: 1 }, true); near(ch - cl, 0, 1e-9, "calm: no beat");
  ok(rng({ low: 1 }, false, true)[1] - rng({ low: 1 }, false, true)[0] < hi - lo, "safe: softer beat");
  ok(E.stateLayers({ low: 0.4 }, 1).ink.amp < E.stateLayers({ low: 1 }, 1).ink.amp, "the level scales it");
});
t("low in the presets: characters only (not minions), not once broken; normStates keeps the level", () => {
  const hero = (h, hm, type = "superhero") => ({ type, system: { derived: { health: { value: h, max: hm }, resolve: { value: 3, max: 6 } } } });
  const S = (a) => invincible.states(a, invincible.stats(a), [], new Set());
  eq(S(hero(1, 6)).low, 1); ok(S(hero(2, 6)).low > 0); eq(S(hero(5, 6)).low, 0);
  eq(S(hero(0, 6)).low, 0); eq(S(hero(0, 6)).broken, true);
  eq(S(hero(1, 10, "minions")).low, 0);
  const hp = { system: { attributes: { hp: { value: 1, max: 20 } } } };
  eq(hitpoints.states(hp, hitpoints.stats(hp), [], new Set()).low, 1);
  eq(E.normStates({ low: 0.456, broken: 1 }), { low: 0.46, broken: true, dying: false, dead: false, despair: false });
  ok(E.sameStates({ low: 0.5 }, { low: 0.501 }) && !E.sameStates({ low: 0.5 }, { low: 0.7 }));
});

/* ---------------- 3. the GM sees the tokens they control ---------------- */
t("GM: sees a moment of any token they control, whatever the audience; the setting turns it off", () => {
  for (const audience of ["owners", "ownersGm", "all"]) {
    ok(seesMoment({ isGM: true, owns: true, playerOwned: false, controlled: true, gmControlled: true, audience }), audience);
    ok(!seesMoment({ isGM: true, owns: true, playerOwned: false, controlled: true, gmControlled: false, audience }), `${audience} off`);
  }
  ok(!seesMoment({ isGM: true, owns: true, playerOwned: true, controlled: false, gmControlled: true, audience: "owners" }), "not controlled: the audience rules");
  ok(!seesMoment({ isGM: false, owns: false, playerOwned: true, controlled: true, gmControlled: true, audience: "owners" }), "a player controlling another's token: no");
});
t("GM: wears the newest controlled token of any character with the setting on; not with it off and audience owners", () => {
  const c = [{ id: "pc", owns: true, playerOwned: true }, { id: "npc", owns: true, playerOwned: false }];
  eq(wornBy({ isGM: true, audience: "owners", gmControlled: true, controlled: c }), "npc");
  eq(wornBy({ isGM: true, audience: "owners", gmControlled: true, controlled: c, lastControlled: "pc" }), "pc");
  eq(wornBy({ isGM: true, audience: "owners", gmControlled: false, controlled: c }), null);
  eq(wornBy({ isGM: true, audience: "owners", gmControlled: true, controlled: [], character: { id: "x" } }), null, "never an assigned character");
});
t("settings: gmControlled is a world setting, on by default, with both languages", () => {
  ok(/reg\("gmControlled",[^\n]*scope: "world"[^\n]*initial: true/.test(read("scripts/foundry/settings.mjs")));
  for (const l of ["en", "pl"]) ok("MSE.Settings.GmControlled.Name" in JSON.parse(read(`lang/${l}.json`)));
});

/* ---------------- 4. minion groups are quieter ---------------- */
t("minor hit: a share of a hit's peak, one soft thud, shorter hold; any strength stays under the lightest single hit", () => {
  const light = E.planEvent({ kind: "hit", strength: E.lossStrength(1, 20) });
  for (const s of [MINION.base, (MINION.base + MINION.cap) / 2, MINION.cap]) {
    const p = E.planEvent({ kind: "hit", strength: s, minor: true });
    ok(p.minor && p.peak < light.peak, `s ${s}`);
    eq(p.thuds.length, 1); ok(p.thuds[0][1] < 1);
  }
  ok(!E.planEvent({ kind: "crit", minor: true }).minor, "only hits are minor");
  ok(minionStrength(1) === MINION.base && minionStrength(4) > minionStrength(1) && minionStrength(10) === MINION.cap, "grows per member, capped");
});
t("minor merges: a character's hit in the same gap is never made minor; two minion hits stay minor", () => {
  const a = E.planEvent({ kind: "hit", strength: 0.2, minor: true }), b = E.planEvent({ kind: "hit", strength: 0.5 });
  eq(E.mergePlans(a, b).minor, false); eq(E.mergePlans(a, a).minor, true);
});
await ta("moments: members lost in one change are ONE minor hit; a character's drop in the same moment makes it a full one", async () => {
  const c = clock(), out = [];
  const m = createMoments({ ...c, play: (l) => out.push(...l) });
  m.drop("g", { stat: "health", strength: 0.2, minor: true }); m.drop("g", { stat: "health", strength: 0.3, minor: true });
  await c.run(QUIET + 5);
  eq(out.length, 1); eq(out[0].minor, true); eq(out[0].strength, 0.3);
  m.drop("h", { stat: "health", strength: 0.12, minor: true }); m.drop("h", { stat: "health", strength: 0.5 });
  await c.run(QUIET + 5);
  eq(out.at(-1).minor, false);
});

/* ---------------- 5. confirmations ---------------- */
t("vehicles: never included, so a vehicle's Health drop never reaches anyone's screen (the driver's neither)", () => {
  const v = { type: "vehicle", system: { derived: { health: { value: 2, max: 10 }, resolve: { value: 0, max: 0 } } } };
  ok(!invincible.include(v));
  /* the watcher reads every change through the preset: an excluded actor has no record, so no moment and no state */
  const w = read("scripts/foundry/watch.mjs");
  ok(/const snap = \(actor\) => \{ try \{ return P\?\.include\(actor\) \? P\.stats\(actor\) : null;/.test(w), "snap goes through include");
  ok(/\(canvas\?\.tokens\?\.controlled \?\? \[\]\)\.filter\(\(t\) => t\.actor && P\?\.include\(t\.actor\)\)/.test(w), "a worn token goes through include");
});
t("a crit shows no injury name: nothing on the screen is text", () => {
  for (const f of ["scripts/render/overlay.mjs", "scripts/render/worker.mjs", "scripts/render/shader.mjs"]) {
    const s = read(f);
    ok(!/textContent|innerText|fillText|insertAdjacentText|createTextNode/.test(s), `${f} writes no text`);
  }
  const inner = read("scripts/render/overlay.mjs").match(/el\.innerHTML = `([^`]*)`/)[1];
  ok(!inner.includes("${"), "the overlay's markup is fixed");
  const call = read("scripts/foundry/watch.mjs").match(/overlay\.play\(\{([^}]*)\}\)/)[1];
  eq(call.split(",").map((x) => x.trim().split(":")[0]).sort(), ["focus", "kind", "minor", "strength", "tier"], "only the look's numbers go to the screen");
});
t("the waits stay: token reaction 3200 ms, LETR 1500 ms polled every 40 ms, gathering 220 ms, late crit 2500 ms", () => {
  eq([REACT_WAIT, IMPACT_WAIT, POLL, REACT_EARLY, QUIET, CRIT_LATE], [3200, 1500, 40, 150, 220, 2500]);
});
/* the single hit's look, against the released 0.1.0 (git 62f6ed3): every plan and layer of a hit and a crit, normal / safe / calm */
let OLD = null;
try {
  const src = execFileSync("git", ["-C", MOD, "show", "62f6ed3:scripts/core/envelope.mjs"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mse-")), "envelope-0.1.0.mjs");
  fs.writeFileSync(f, src);
  OLD = await import(pathToFileURL(f).href);
} catch { OLD = null; }
t("the single hit (and the crit) look exactly as in 0.1.0", () => {
  if (!OLD) { console.warn("decisions.test: git 62f6ed3 not readable, the 0.1.0 comparison is skipped"); return; }
  for (const o of [{ kind: "hit", strength: 0.22 }, { kind: "hit", strength: 0.5 }, { kind: "hit", strength: 0.9 }, { kind: "hit", strength: 1 }, { kind: "crit", tier: "wound" }, { kind: "crit", tier: "lethal", strength: 1 }])
    for (const mode of [{}, { safe: true }, { calm: true }]) {
      const a = E.planEvent({ ...o, ...mode }), b = OLD.planEvent({ ...o, ...mode });
      for (const k of ["kind", "tier", "s", "dur", "attack", "peak", "thuds", "hold"]) eq(a[k], b[k], `${o.kind} ${o.strength ?? o.tier} ${JSON.stringify(mode)} ${k}`);
      for (let x = 0; x < a.dur; x += 25) eq(E.eventLayers(a, x), OLD.eventLayers(b, x), `layers at ${x}`);
    }
  eq(E.lossStrength(3, 8, 8), OLD.lossStrength(3, 8, 8));
  for (const id of ["broken", "dying", "dead", "despair"]) eq(E.STATE_LOOK[id], OLD.STATE_LOOK[id], id);
});

/* ---------------- the hit's red over dark maps (owner, 2026-12-06 live clips) ---------------- */
t("red pass: the rim's own colour lies over the multiply pass (partial, duller and less when photosensitive)", () => {
  ok(RED_OVER > 0 && RED_OVER < 1);
  ok(/uniform float uPass;/.test(FRAG) && /if \(uPass > 0\.5\)/.test(FRAG));
  ok(/RED_OVER \* \(1\.0 - 0\.35 \* safe\)/.test(FRAG), "less red over a photosensitive seat");
  const css = read("styles/screen-effects.css");
  ok(/#mse-canvas-red \{ mix-blend-mode: normal; \}/.test(css) && /#mse-canvas, #mse-canvas-red \{/.test(css));
  ok(/canvasRed: offRed/.test(read("scripts/render/overlay.mjs")) && /m\.canvasRed/.test(read("scripts/render/worker.mjs")));
});
