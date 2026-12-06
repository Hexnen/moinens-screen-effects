import { t, ok, eq } from "./_t.mjs";
import { invincible, critOf, critNumber, MINION } from "../../scripts/presets/invincible.mjs";
import { hitpoints } from "../../scripts/presets/hitpoints.mjs";
import { pickPreset, registerPreset, getPreset } from "../../scripts/presets/index.mjs";

const hero = (h, hm, r, rm, type = "superhero") => ({ type, system: { derived: { health: { value: h, max: hm }, resolve: { value: r, max: rm } } } });
t("invincible: characters in, challenges and vehicles out", () => {
  ok(invincible.include(hero(1, 1, 1, 1))); ok(invincible.include(hero(1, 1, 1, 1, "npc"))); ok(invincible.include(hero(1, 1, 1, 1, "minions")));
  ok(!invincible.include(hero(1, 1, 1, 1, "challenge"))); ok(!invincible.include(hero(1, 1, 1, 1, "vehicle")));
});
t("invincible: stats read derived health / resolve; minions have no resolve effect", () => {
  eq(invincible.stats(hero(3, 8, 2, 6)), { health: { value: 3, max: 8 }, resolve: { value: 2, max: 6 } });
  eq(invincible.stats(hero(3, 10, 2, 6, "minions")).resolve, null);
});
t("invincible: minions are quieter: a minor hit, weaker than any character's hit, growing a little per member, capped", () => {
  const m = (from, to) => invincible.strength("health", from, to, 10, { type: "minions" });
  ok(m(3, 2) < invincible.strength("health", 10, 9, 10, { type: "npc" }), "one member lost < a character's lightest loss");
  ok(m(5, 3) > m(5, 4), "two members lost read a little more than one");
  ok(m(10, 0) <= MINION.cap + 1e-9, "a whole group lost stays under the cap");
  ok(invincible.minor({ type: "minions" }) && !invincible.minor({ type: "superhero" }));
});
t("invincible: crit numbers by name, id, flag; tiers", () => {
  eq(critNumber({ name: "Skewered!" }), 11);
  eq(critNumber({ name: "x", _stats: { compendiumSource: "Compendium.invincible.items.Item.mkdA3OyOFH5A3iiz" } }), 12);
  eq(critNumber({ name: "x", flags: { "invincible-plus-ultra": { tactics: { crit: 7 } } } }), 7);
  eq(critNumber({ name: "Przebity!" }, { byName: new Map([["przebity!", 11]]), byId: new Map() }), 11);
  eq(critOf({ type: "criticalInjury", name: "Torn suit!" }).tier, "scratch");
  eq(critOf({ type: "criticalInjury", name: "Unknown", system: { lethal: true } }).tier, "lethal");
  eq(critOf({ type: "criticalInjury", name: "Unknown" }).tier, "wound");
  eq(critOf({ type: "gear", name: "Skewered!" }), null);
});
t("invincible: states", () => {
  const S = (a, crits = [], st = new Set()) => { const { low, ...rest } = invincible.states(a, invincible.stats(a), crits, st); return rest; };
  eq(S(hero(3, 8, 2, 6)), { broken: false, dying: false, dead: false, despair: false });
  eq(S(hero(0, 8, 2, 6)), { broken: true, dying: false, dead: false, despair: false });
  eq(S(hero(0, 8, 2, 6), [{ tier: "lethal" }]), { broken: false, dying: true, dead: false, despair: false });
  eq(S(hero(0, 8, 2, 6), [{ tier: "fatal" }]), { broken: false, dying: false, dead: true, despair: false });
  eq(S(hero(5, 8, 2, 6), [], new Set(["dead"])).dead, true);
  eq(S(hero(5, 8, 0, 6)), { broken: false, dying: false, dead: false, despair: true });
  eq(S(hero(0, 8, 0, 6)).despair, true, "broken and stressed out together");
  eq(S(hero(0, 0, 0, 0)), { broken: false, dying: false, dead: false, despair: false }, "no bars: no states");
  eq(S(hero(5, 8, 2, 6), [{ tier: "lethal" }]).dying, false, "a stabilised lethal crit while standing is not dying");
});
t("hitpoints: dnd5e-style hp, down and dead", () => {
  const a = { system: { attributes: { hp: { value: 0, max: 20, tempmax: 5 } } } };
  ok(hitpoints.include(a)); eq(hitpoints.stats(a).health, { value: 0, max: 25 });
  eq(hitpoints.states(a, hitpoints.stats(a), [], new Set()).broken, true);
  eq(hitpoints.states({ system: { attributes: { hp: { value: 0, max: 20 }, death: { failure: 2 } } } }, { health: { value: 0, max: 20 } }, [], new Set()).dying, true);
  eq(hitpoints.states(a, hitpoints.stats(a), [], new Set(["dead"])).dead, true);
  ok(!hitpoints.include({ system: {} }));
});
t("registry: auto picks the system's preset, else hit points; registerPreset validates", () => {
  eq(pickPreset("invincible").id, "invincible");
  eq(pickPreset("dnd5e").id, "hitpoints");
  eq(pickPreset("dnd5e", "none"), null);
  eq(pickPreset("invincible", "hitpoints").id, "hitpoints");
  let threw = false; try { registerPreset({ id: "x" }); } catch { threw = true; } ok(threw);
  registerPreset({ id: "test-sys", systems: ["testsys"], include: () => true, stats: () => ({}), strength: () => 0.5, states: () => ({}) });
  eq(pickPreset("testsys").id, "test-sys"); ok(getPreset("test-sys").critOf() === null);
});
