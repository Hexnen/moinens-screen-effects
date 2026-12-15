/* Moinen's Screen Effects: saving a list of switched-off effects (PURE; node tests: dev/tests/watch-bughunt6.test.mjs).
   A window shows some effects' switches; Save applies only the switches the user flipped since the window was drawn, over the list
   as it is NOW: a change another GM (or another tab) saved meanwhile stays, and effects this window does not show are kept. */

/**
 * @param {string[]} fresh      the stored list now
 * @param {string[]} shown      the effect ids the window showed
 * @param {string[]} beforeOff  the ids that were off when the window was drawn
 * @param {string[]} afterOff   the shown ids that are off in the form now
 * @returns {string[]}          the list to store
 */
export function applyToggles(fresh, shown, beforeOff, afterOff) {
  const out = new Set(Array.isArray(fresh) ? fresh : []);
  const was = new Set(beforeOff ?? []), now = new Set(afterOff ?? []);
  for (const id of shown ?? []) {
    if (was.has(id) === now.has(id)) continue;
    if (now.has(id)) out.add(id); else out.delete(id);
  }
  return [...out];
}
