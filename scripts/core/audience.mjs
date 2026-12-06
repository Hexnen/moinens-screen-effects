/* Moinen's Screen Effects: WHO sees an effect (PURE; node tests: dev/tests/audience.test.mjs).
   The effects are a character's own: by default only the seats of the players who OWN the hit character see them (the GM owns every
   actor, so ownership alone never counts for a GM). The table (GM, world setting `audience`) may widen it:
     owners    players who own the character                                       (default)
     ownersGm  ... and the GM, for characters a player owns
     all       ... and every seat, for characters a player owns, while that seat can see the character's token
   Each seat may still switch every effect, or single effects, off for itself (client settings): the caller checks those. */

export const AUDIENCES = ["owners", "ownersGm", "all"];

/**
 * May this seat be shown a moment (hit, crit, stress) of this character?
 * f = { isGM, owns (this user is an OWNER of the actor), playerOwned (some non-GM user owns it), tokenVisible (this seat sees one of
 *       its tokens on the viewed scene), audience }
 */
export function seesMoment(f) {
  const aud = AUDIENCES.includes(f?.audience) ? f.audience : "owners";
  if (!f?.isGM && f?.owns) return true;
  if (!f?.playerOwned) return false;
  if (f?.isGM) return aud === "ownersGm" || (aud === "all" && !!f.tokenVisible);
  return aud === "all" && !!f.tokenVisible;
}

/**
 * Whose lasting states (broken, dead, resolve at zero) this seat wears: ONE character, the one the seat plays now.
 * c = { isGM, audience, controlled: [{ id, owns, playerOwned }] newest last, lastControlled: id | null, character: { id } | null }
 * A player: the newest controlled token they own, else their assigned character. A GM (only with ownersGm / all): the newest
 * controlled token of a character a player owns. -> id | null
 */
export function wornBy(c) {
  const aud = AUDIENCES.includes(c?.audience) ? c.audience : "owners";
  const list = Array.isArray(c?.controlled) ? c.controlled : [];
  const ok = (t) => !!t && (c?.isGM ? t.playerOwned : t.owns);
  if (c?.isGM && aud === "owners") return null;
  const last = list.find((t) => t.id === c?.lastControlled);
  if (ok(last)) return last.id;
  for (let i = list.length - 1; i >= 0; i--) if (ok(list[i])) return list[i].id;
  if (!c?.isGM && c?.character) return c.character.id;
  return null;
}
