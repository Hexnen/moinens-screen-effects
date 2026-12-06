/* Moinen's Screen Effects: the preset registry (PURE). A preset tells the module how ONE game system keeps its characters' harm:
     { id, label, systems: [game.system.id ...] (empty = a fallback for any system), labels: { broken?, despair?, stress? },
       has: { crit, stress, despair }, include(actor), stats(actor) -> { health: {value,max}|null, resolve: {value,max}|null },
       strength(stat, from, to, max, actor) -> 0..1, minor?(actor) -> a quieter hit (e.g. minion groups), critOf(item, table) -> { n, tier } | null,
       states(actor, stats, crits, statuses) -> { low (0..1), broken, dying, dead, despair } }
   Other modules add one with game.modules.get("moinens-screen-effects").api.registerPreset(preset). */
import { invincible } from "./invincible.mjs";
import { hitpoints } from "./hitpoints.mjs";

const REQUIRED = ["id", "include", "stats", "strength", "states"];
const presets = new Map([[invincible.id, invincible], [hitpoints.id, hitpoints]]);

export function registerPreset(p) {
  for (const k of REQUIRED) if (!p?.[k]) throw new Error(`moinens-screen-effects | a preset needs "${k}"`);
  presets.set(p.id, { systems: [], labels: {}, has: {}, critOf: () => null, ...p });
  return p.id;
}
export const presetIds = () => [...presets.keys()];
export const getPreset = (id) => presets.get(id) ?? null;

/** The preset for this world: the table's choice, or "auto" = the one naming this system, else the generic hit-point one. */
export function pickPreset(systemId, choice = "auto") {
  if (choice === "none") return null;
  if (choice && choice !== "auto" && presets.has(choice)) return presets.get(choice);
  for (const p of presets.values()) if (p.systems?.includes(systemId)) return p;
  return presets.get("hitpoints");
}
