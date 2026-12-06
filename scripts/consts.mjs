/* Moinen's Screen Effects: the module's names, shared by every Foundry-side file. */
export const MOD = "moinens-screen-effects";
export const LOG = "moinens-screen-effects |";
/** the effects a seat or the table can switch off one by one (states: broken covers broken / dying / dead; low = the heartbeat of
    Health close to 0; push = Resolve spent by choice) */
export const EFFECTS = ["hit", "crit", "low", "broken", "stress", "push", "despair"];
/** Hook called on every seat that plays a moment: { actor (uuid), kind (hit | crit | stress | push), strength, tier, minor, shown (bool: drawn on this seat) } */
export const HOOK_MOMENT = "moinensScreenEffects.moment";
/** Hook called when the worn lasting states change on this seat: { actor (uuid) | null, states { low (0..1), broken, dying, dead, despair } } */
export const HOOK_STATES = "moinensScreenEffects.states";
