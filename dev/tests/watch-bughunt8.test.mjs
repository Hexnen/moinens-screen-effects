// bughunt 8 (no Foundry): the worn character is deleted while its lasting state is on (a dead PC removed from the world):
// the player's screen kept the dead look until something else happened to change.
import { ta, ok } from "./_t.mjs";

const hooks = new Map();
const settings = new Map([["moinens-screen-effects.enabled", true], ["moinens-screen-effects.show", true], ["moinens-screen-effects.audience", "owners"]]);
const hero = { uuid: "Actor.c", type: "hero", isOwner: true, hasPlayerOwner: true, items: [], statuses: new Set(["dead"]), system: { attributes: { hp: { value: 0, max: 10 } } }, getActiveTokens: () => [] };
let exists = true;
globalThis.foundry = { data: { fields: {} } };
globalThis.Hooks = { on: (h, f) => { (hooks.get(h) ?? hooks.set(h, []).get(h)).push(f); return 1; }, callAll: () => true };
globalThis.game = { user: { isGM: false, get character() { return exists ? hero : null; } }, actors: [hero], settings: { get: (m, k) => { const v = settings.get(`${m}.${k}`); if (v === undefined) throw new Error("unset"); return v; }, settings: new Map() } };
globalThis.canvas = { tokens: { controlled: [], placeables: [] } };
globalThis.fromUuidSync = (id) => (exists && id === hero.uuid ? hero : null);
globalThis.fromUuid = async () => null;

const { createWatch } = await import("../../scripts/foundry/watch.mjs");
const { hitpoints } = await import("../../scripts/presets/hitpoints.mjs");

await ta("BH8-SE1: deleting the worn character clears its lasting states", async () => {
  const shown = [];
  const overlay = { mode: "gl", el: { getBoundingClientRect: () => ({ width: 0 }) }, setStates: (s) => shown.push(s), play() {}, place() {} };
  createWatch({ overlay, sequencer: { afterBlow: async () => {} }, preset: hitpoints });
  ok(shown.at(-1)?.dead, "dead look on");
  exists = false;
  for (const f of hooks.get("deleteActor") ?? []) f(hero, {}, "gm");
  await new Promise((r) => setTimeout(r, 90));
  ok(!shown.at(-1).dead, "dead look off after the actor is gone");
});
