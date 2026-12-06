/* Moinen's Screen Effects: the INVINCIBLE preset (game.system.id "invincible"; PURE, node tests: dev/tests/presets.test.mjs).
   Rules from the core book (module invincible-core) and the system's code, never the Quickstart:
     - Health and Resolve live in system.derived.health / .resolve { value, max } (models/actors/base-actor.mjs);
     - Health 0 = BROKEN ("broken by damage"): out of action; a critical injury is rolled at once, D6 + the damage past 0
       (helpers/rolls.mjs applyTargetDamage: the table "Critical Injuries", then the item is created on the actor);
     - injuries 10 and 11 kill unless stabilized (we show DYING while broken), 12 and 13+ are death (DEAD);
     - Resolve 0 = "stressed out": the hero still acts but cannot push (book "Stress"); the owner's look for it: a darker vignette;
     - CHALLENGE actors reuse the two fields as Challenge Rating / Time Limit: never a character, excluded; VEHICLES use Health as
       Durability and take no crits: excluded, so a vehicle's Health drop never touches its driver's screen (owner, 2026-12-06);
     - MINIONS: Health = members left (max is always 10), no critical injuries, no heartbeat: QUIETER (owner, 2026-12-06): members
       lost in one change are ONE weak hit that grows a little per member, capped below a light single hit (MINION);
     - Health close to 0 before broken: the `low` heartbeat level (core/envelope.mjs lowLevel, provisional threshold). */
import { lossStrength, tierOfRoll, lowLevel } from "../core/envelope.mjs";

/** a minion group's hit: base + per member lost after the first, never above cap (a single character's lightest hit is 0.22+) */
export const MINION = { base: 0.2, per: 0.05, cap: 0.4 };
export const minionStrength = (lost) => (lost > 0 ? Math.min(MINION.cap, MINION.base + MINION.per * (Math.ceil(lost) - 1)) : 0);

/** The table's results by the injury's English name (book, "Critical Injuries"); the live table read by the Foundry side wins. */
export const CRIT_BY_NAME = {
  "torn suit!": 1, "bruised!": 2, "bloodied!": 3, "beaten up!": 4, "concussed!": 5, "battered!": 6, "crushed arm!": 7,
  "crushed leg!": 8, "cracked skull!": 9, "crushed!": 10, "skewered!": 11, "head crushed!": 12, "torn apart!": 13
};
/** The system compendium's item ids of the same injuries (invincible.items pack). */
export const CRIT_BY_ID = {
  bvXqkEwb8cZ2mjdG: 1, l42Dx4TDxIqdCyNj: 2, "4X4nw1do9wEOAaLx": 3, Oulgf3tY7eF7k0S6: 4, BQ2ZvGMxdvdn1GLB: 5, eiaM2iUvvuyuzuSo: 6,
  szsPStiukxD3MM78: 7, JOSHBQVB8PNv8OIp: 8, J9w7MzQ3WytXeXqT: 9, "4KReB7uDfAwudDfF": 10, Hdn2EE7l4oWGsJt0: 11, mkdA3OyOFH5A3iiz: 12,
  zRM9fp5i6eFMbd48: 13
};
const TYPES = new Set(["superhero", "npc", "minions"]);
const PU = "invincible-plus-ultra";
const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null);
const bar = (b) => { const value = num(b?.value), max = num(b?.max); return value === null ? null : { value, max: max ?? 0 }; };

/** The injury's number on the table, or null. `table` = { byName: Map, byId: Map } read live (optional). */
export function critNumber(item, table = null) {
  const flag = num(item?.flags?.[PU]?.tactics?.crit);           // plus-ultra's tactics write the number they rolled
  if (flag !== null) return flag;
  const name = String(item?.name ?? "").trim().toLowerCase();
  const src = String(item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId ?? "");
  const id = src.split(".").pop();
  for (const v of [table?.byId?.get(id), table?.byName?.get(name), CRIT_BY_ID[id], CRIT_BY_NAME[name]]) if (Number.isFinite(v)) return v;
  return null;
}
/** A critical injury item -> { n, tier } (n may be null: an injury the table does not know; then `lethal` decides), else null. */
export function critOf(item, table = null) {
  if (item?.type !== "criticalInjury") return null;
  const n = critNumber(item, table);
  let tier = tierOfRoll(n ?? NaN);
  if (n === null && item?.system?.lethal === true) tier = "lethal";
  return { n, tier };
}

export const invincible = {
  id: "invincible",
  label: "MSE.Preset.invincible",
  systems: ["invincible"],
  labels: { broken: "MSE.Effect.brokenInvincible", despair: "MSE.Effect.despairInvincible" },
  has: { crit: true, stress: true, despair: true },
  /** the system's "Critical Injuries" table (helpers/rolls.mjs applyTargetDamage draws from it): read once, live, for names / ids */
  critTable: "Compendium.invincible.rolltables.RollTable.lRIHdMV6UBdDaeae",
  include: (actor) => TYPES.has(actor?.type),
  stats(actor) {
    const d = actor?.system?.derived;
    const health = bar(d?.health), resolve = actor?.type === "minions" ? null : bar(d?.resolve);
    return { health, resolve };
  },
  strength(stat, from, to, max, actor) {
    const loss = from - to;
    if (actor?.type === "minions") return minionStrength(loss);
    return lossStrength(loss, max, from);
  },
  /** a minion group's hit is a MINOR one (core/envelope.mjs MINOR) */
  minor: (actor) => actor?.type === "minions",
  critOf,
  /** the lasting states: crits = [{ n, tier }] of the actor's injuries, statuses = Set of status ids */
  states(actor, stats, crits = [], statuses = new Set()) {
    const h = stats?.health, r = stats?.resolve;
    const broken = !!h && h.max > 0 && h.value <= 0;
    const fatal = crits.some((c) => c.tier === "fatal");
    const dead = statuses.has("dead") || (broken && fatal) || (actor?.type !== "minions" && fatal);
    const dying = !dead && broken && crits.some((c) => c.tier === "lethal");
    const despair = !!r && r.max > 0 && r.value <= 0 && !dead;
    const low = actor?.type === "minions" || !h ? 0 : lowLevel(h.value, h.max);
    return { low, broken: broken && !dead && !dying, dying, dead, despair };
  }
};
