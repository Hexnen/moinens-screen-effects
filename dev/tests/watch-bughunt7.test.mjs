// bughunt 7 (no Foundry): a lasting state held back for a blow is put on 350 ms after the moment played. A newer refresh
// inside those 350 ms (the GM picks another token) must win: the old timer put the previous character's state back.
import { ta, ok } from "./_t.mjs";

const hooks = new Map();
const settings = new Map([["moinens-screen-effects.enabled", true], ["moinens-screen-effects.show", true], ["moinens-screen-effects.audience", "owners"]]);
const mk = (id, value) => ({ uuid: id, type: "hero", isOwner: true, hasPlayerOwner: true, items: [], statuses: new Set(), system: { attributes: { hp: { value, max: 10 } } }, getActiveTokens: () => [] });
const hurt = mk("Actor.a", 10), healthy = mk("Actor.b", 10);
const all = new Map([[hurt.uuid, hurt], [healthy.uuid, healthy]]);
const token = (actor) => ({ id: `t-${actor.uuid}`, actor, controlled: true });
globalThis.foundry = { data: { fields: {} } };
globalThis.Hooks = { on: (h, f) => { (hooks.get(h) ?? hooks.set(h, []).get(h)).push(f); return 1; }, callAll: () => true };
globalThis.game = { user: { isGM: true }, actors: [hurt, healthy], settings: { get: (m, k) => { const v = settings.get(`${m}.${k}`); if (v === undefined) throw new Error("unset"); return v; }, settings: new Map() } };
globalThis.canvas = { tokens: { controlled: [], placeables: [] } };
globalThis.fromUuidSync = (id) => all.get(id) ?? null;
globalThis.fromUuid = async () => null;

const { createWatch } = await import("../../scripts/foundry/watch.mjs");
const { hitpoints } = await import("../../scripts/presets/hitpoints.mjs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = (h, ...a) => { for (const f of hooks.get(h) ?? []) f(...a); };

await ta("BH7-SE1: another token picked right after a blow keeps its own state (the held one does not come back)", async () => {
  const shown = [];
  const overlay = { mode: "gl", el: { getBoundingClientRect: () => ({ width: 0 }) }, setStates: (s) => shown.push(s), play() {}, place() {} };
  let played = null;
  const sequencer = { afterBlow: () => new Promise((r) => { played = r; }) };
  canvas.tokens.controlled = [token(hurt)];
  createWatch({ overlay, sequencer, preset: hitpoints });
  call("controlToken", token(hurt), true);
  await sleep(90);
  hurt.system.attributes.hp.value = 0;                  // the blow: down
  call("updateActor", hurt, { system: {} }, {}, "gm");
  await sleep(260);                                     // the moment waits for its blow to be shown
  played({});
  await sleep(40);                                      // played; the held "broken" is due in 350 ms
  canvas.tokens.controlled = [token(healthy)];
  call("controlToken", token(healthy), true);
  await sleep(500);
  ok(shown.length > 0 && !shown.at(-1).broken, `the healthy token's screen is clean (last: ${JSON.stringify(shown.at(-1))})`);
});
