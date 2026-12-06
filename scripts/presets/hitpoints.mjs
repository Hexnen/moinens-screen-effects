/* Moinen's Screen Effects: the GENERIC hit-point preset (any system keeping system.attributes.hp { value, max }: dnd5e, pf2e, many
   more; PURE, node tests: dev/tests/presets.test.mjs). Damage = an hp drop, down = hp 0, dead = Foundry's defeated status ("dead").
   No crits and no stress here: a system with those gets its own preset (presets/invincible.mjs is the example). */
import { lossStrength, lowLevel } from "../core/envelope.mjs";

const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null);

export const hitpoints = {
  id: "hitpoints",
  label: "MSE.Preset.hitpoints",
  systems: [],                                  // the fallback for any system that has the field
  labels: {},
  has: { crit: false, stress: false, despair: false },
  include: (actor) => num(actor?.system?.attributes?.hp?.value) !== null,
  stats(actor) {
    const hp = actor?.system?.attributes?.hp;
    const value = num(hp?.value);
    if (value === null) return { health: null, resolve: null };
    const max = num(hp?.effectiveMax) ?? ((num(hp?.max) ?? 0) + (num(hp?.tempmax) ?? 0));
    return { health: { value, max }, resolve: null };
  },
  strength: (stat, from, to, max) => lossStrength(from - to, max, from),
  critOf: () => null,
  states(actor, stats, crits = [], statuses = new Set()) {
    const h = stats?.health;
    const dead = statuses.has("dead");
    const down = !!h && h.max > 0 && h.value <= 0;
    /* dnd5e: failed death saves make it a dying heart */
    const fails = num(actor?.system?.attributes?.death?.failure) ?? 0;
    const dying = !dead && down && fails > 0;
    return { low: h && !dead ? lowLevel(h.value, h.max) : 0, broken: down && !dead && !dying, dying, dead, despair: false };
  }
};
