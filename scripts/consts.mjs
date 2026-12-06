/* Moinen's Screen Effects: the module's names, shared by every Foundry-side file. */
export const MOD = "moinens-screen-effects";
export const LOG = "moinens-screen-effects |";
/** the effects a seat or the table can switch off one by one (states: broken covers broken / dying / dead) */
export const EFFECTS = ["hit", "crit", "broken", "stress", "despair"];
/** Hook called on every seat that plays a moment: { actor (uuid), kind, strength, tier, shown (bool: drawn on this seat) } */
export const HOOK_MOMENT = "moinensScreenEffects.moment";
/** Hook called when the worn lasting states change on this seat: { actor (uuid) | null, states { broken, dying, dead, despair } } */
export const HOOK_STATES = "moinensScreenEffects.states";
