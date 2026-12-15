// bughunt 6: the Foundry side of the lasting states and the effects window, with tiny Foundry stand-ins (no Foundry).
//   BH6-SE1: a preview of a state (api.states(s, ms), the window's Preview) ended by clearing the overlay and asking the watcher to
//            refresh; the watcher saw "same character, same states" and drew nothing, so the worn character's real lasting state
//            (low Health, broken...) stayed off until something changed.
//   BH6-SE2: the effects window wrote the whole tableOff / off list from its render-time checkboxes: a second GM's change saved
//            meanwhile was undone, and ids not shown for this preset were dropped.
import { ta, t, ok, eq } from "./_t.mjs";
import { applyToggles } from "../../scripts/core/toggles.mjs";

const hooks = new Map();
const settings = new Map([["moinens-screen-effects.enabled", true], ["moinens-screen-effects.show", true], ["moinens-screen-effects.audience", "owners"]]);
const actor = { uuid: "Actor.a", isOwner: true, hasPlayerOwner: true, items: [], statuses: new Set(), system: { attributes: { hp: { value: 1, max: 10 } } }, getActiveTokens: () => [] };
globalThis.foundry = { data: { fields: {} } };
globalThis.Hooks = { on: (h, f) => { (hooks.get(h) ?? hooks.set(h, []).get(h)).push(f); return 1; }, callAll: () => true };
globalThis.game = { user: { isGM: false, character: actor }, actors: [actor], settings: { get: (m, k) => { const v = settings.get(`${m}.${k}`); if (v === undefined) throw new Error("unset"); return v; }, settings: new Map() } };
globalThis.canvas = { tokens: { controlled: [], placeables: [] } };
globalThis.fromUuidSync = (id) => (id === actor.uuid ? actor : null);
globalThis.fromUuid = async () => null;

const { createWatch } = await import("../../scripts/foundry/watch.mjs");
const { hitpoints } = await import("../../scripts/presets/hitpoints.mjs");

await ta("BH6-SE1: a forced refresh after a preview puts the worn character's lasting state back on the overlay", async () => {
  const shown = [];
  const overlay = { mode: "gl", el: { getBoundingClientRect: () => ({ width: 0 }) }, setStates: (s) => shown.push(s), play() {}, place() {} };
  const sequencer = { afterBlow: async () => ({}) };
  const watch = createWatch({ overlay, sequencer, preset: hitpoints });
  ok(shown.length >= 1 && shown.at(-1).low > 0, "the worn character's low Health is shown at start");
  /* the preview: the overlay is set by hand, then cleared */
  overlay.setStates({ dead: true });
  overlay.setStates({});
  watch.refresh({ force: true });
  ok(shown.at(-1).low > 0, `after the preview the low-Health state is drawn again (last: ${JSON.stringify(shown.at(-1))})`);
  /* a plain refresh with nothing changed still draws nothing new */
  const n = shown.length;
  watch.refresh();
  eq(shown.length, n, "no redraw without a change");
});

t("BH6-SE2: only the switches this window changed are applied, over the FRESH list", () => {
  /* rendered with tableOff [], the GM unticks "hit"; meanwhile another GM switched "stress" off */
  eq(applyToggles(["stress"], ["hit", "crit", "stress"], [], ["hit"]).sort(), ["hit", "stress"]);
  /* rendered with ["crit"]; this GM ticks crit back on; another GM added "push" meanwhile */
  eq(applyToggles(["crit", "push"], ["hit", "crit", "push"], ["crit"], []), ["push"]);
  /* ids this preset does not show are kept */
  eq(applyToggles(["despair"], ["hit", "crit"], ["despair"], []), ["despair"]);
  /* nothing changed: the fresh list stands as it is */
  eq(applyToggles(["stress"], ["hit", "stress"], [], []), ["stress"]);
});
