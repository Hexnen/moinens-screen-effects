/* Moinen's Screen Effects: the Foundry side of the effects. Every seat watches the same document changes (no sockets, nothing written):
     - Health / Resolve of a character dropped (updateActor; an unlinked token's updateToken delta) -> a moment (core/moments.mjs);
       the values before the change come from this seat's own record of each character (Foundry's update hooks do not carry them);
     - a critical injury came (createItem, the preset's critOf) -> the moment becomes a crit (or a late wave of one);
     - a Resolve drop is a chosen spend (push) when the same user's roll message of that character came or went around it
       (create / update / deleteChatMessage, core/moments.mjs chosenSpend), else stress taken;
     - the worn character's lasting states (broken / dying / dead / resolve at zero) are worked out again whenever anything that can
       change them happens (its stats, items, statuses, which token this seat controls, the user's character).
   Who sees what: core/audience.mjs; what each seat switched off: settings.mjs effectOn. A moment of a character waits for its blow
   to be shown (foundry/sequence.mjs), and a lasting state that the same blow brings waits for that moment, so the blow lands first. */
import { MOD, LOG, HOOK_MOMENT, HOOK_STATES } from "../consts.mjs";
import { createMoments, chosenSpend, SPEND } from "../core/moments.mjs";
import { seesMoment, wornBy } from "../core/audience.mjs";
import { STATES, normStates, sameStates } from "../core/envelope.mjs";
import { get, effectOn } from "./settings.mjs";

export function createWatch({ overlay, sequencer, preset }) {
  let P = preset;
  const record = new Map();                       // actor uuid -> { health, resolve } as this seat last saw them
  const table = { byName: new Map(), byId: new Map(), read: false };
  let lastControlled = null;                      // actor uuid of the token this seat controlled last
  let worn = { key: null, states: {} }, heldStates = null, statesTimer = 0;
  const rolls = new Map();                        // actor uuid -> [{ at, user }] its roll messages lately (a push's evidence)
  const warn = (err) => console.warn(LOG, err);

  const snap = (actor) => { try { return P?.include(actor) ? P.stats(actor) : null; } catch { return null; } };
  const keyOf = (actor) => actor?.uuid ?? null;
  function remember(actor) { const k = keyOf(actor), s = snap(actor); if (k && s) record.set(k, s); }
  function rememberAll() {
    record.clear();
    for (const a of game.actors ?? []) remember(a);
    for (const t of canvas?.tokens?.placeables ?? []) if (t.actor && !t.document.actorLink) remember(t.actor);
  }
  const tokensOf = (actor) => { try { return actor?.isToken ? [actor.token?.object].filter(Boolean) : actor?.getActiveTokens?.(true, false) ?? []; } catch { return []; } };

  /* ---------------- moments ---------------- */
  const moments = createMoments({
    now: () => performance.now(),
    setTimer: (f, ms) => setTimeout(f, ms),
    clearTimer: (t) => clearTimeout(t),
    gate: async (m) => { await sequencer.afterBlow(m.meta?.tokens ?? [], m.t0); },
    spend: (key, drop) => chosenSpend(rolls.get(key), drop),
    play: (list) => { for (const ev of list) playOne(ev); if (heldStates) { const h = heldStates; heldStates = null; clearTimeout(statesTimer); statesTimer = setTimeout(() => applyStates(h), 350); } }
  });

  function focusOf(actor) {
    try {
      const t = tokensOf(actor)[0];
      const r = overlay.el.getBoundingClientRect();
      if (!t || !r.width || !canvas?.stage) return [0.5, 0.5];
      const c = canvas.clientCoordinatesFromCanvas?.(t.center) ?? canvas.stage.worldTransform.apply(t.center);
      return [(c.x - r.left) / r.width, (c.y - r.top) / r.height];
    } catch { return [0.5, 0.5]; }
  }
  function mayShow(actor) {
    try {
      const toks = tokensOf(actor);
      return seesMoment({
        isGM: !!game.user?.isGM, owns: !!actor?.isOwner, playerOwned: !!actor?.hasPlayerOwner, audience: get("audience", "owners"),
        tokenVisible: toks.some((t) => t?.isVisible ?? t?.visible),
        controlled: toks.some((t) => t?.controlled), gmControlled: get("gmControlled", true) !== false
      });
    } catch { return false; }
  }
  function playOne(ev) {
    const actor = fromUuidSync(ev.key);
    const kind = ev.kind;
    const shown = !!actor && effectOn(kind) && mayShow(actor) && overlay.mode !== "none";
    /* only the look's numbers go to the screen: never the injury's name or any text (owner, 2026-12-06: no injury name on screen) */
    if (shown) overlay.play({ kind, strength: ev.strength, tier: ev.tier, minor: !!ev.minor, focus: focusOf(actor) });
    try { Hooks.callAll(HOOK_MOMENT, { actor: ev.key, kind, strength: ev.strength, tier: ev.tier ?? null, minor: !!ev.minor, shown }); } catch (err) { warn(err); }
  }

  function changed(actor, by = null) {
    if (!P || !actor) return;
    const k = keyOf(actor), now = snap(actor);
    if (!k || !now) return;
    const was = record.get(k);
    record.set(k, now);
    if (was) {
      const meta = { tokens: tokensOf(actor).map((t) => t.id) };
      const minor = !!P.minor?.(actor);
      for (const stat of ["health", "resolve"]) {
        const a = was[stat], b = now[stat];
        if (!a || !b || !(b.value < a.value)) continue;
        if (stat === "resolve" && !P.has?.stress) continue;
        const strength = P.strength(stat, a.value, b.value, b.max, actor);
        if (strength > 0) moments.drop(k, { stat, strength, from: a.value, to: b.value, max: b.max, meta, by, minor });
      }
    }
    if (k === worn.key || worn.key === null) refreshStates();
  }

  /* ---------------- the crit table ---------------- */
  async function readTable() {
    if (table.read || !P?.critTable) return;
    table.read = true;
    try {
      const t = await fromUuid(P.critTable);
      for (const r of t?.results ?? []) {
        const n = Array.isArray(r.range) ? r.range[0] : null;
        if (!Number.isFinite(n)) continue;
        const id = String(r.documentUuid ?? r.documentId ?? "").split(".").pop();
        if (id) table.byId.set(id, n);
        for (const nm of [r.name, r.description]) if (typeof nm === "string" && nm.trim() && nm.length < 80) table.byName.set(nm.trim().toLowerCase(), n);
      }
    } catch (err) { warn(err); }
  }
  const critsOf = (actor) => { try { return [...(actor?.items ?? [])].map((i) => P.critOf?.(i, table)).filter(Boolean); } catch { return []; } };

  /* ---------------- lasting states ---------------- */
  function wornActor() {
    try {
      const controlled = (canvas?.tokens?.controlled ?? []).filter((t) => t.actor && P?.include(t.actor)).map((t) => ({ id: t.actor.uuid, owns: !!t.actor.isOwner, playerOwned: !!t.actor.hasPlayerOwner }));
      let ch = game.user?.character ?? null;
      const chTok = ch?.getActiveTokens?.(false, false)?.[0];
      if (chTok?.actor) ch = chTok.actor;
      const id = wornBy({ isGM: !!game.user?.isGM, audience: get("audience", "owners"), gmControlled: get("gmControlled", true) !== false, controlled, lastControlled, character: ch && P?.include(ch) ? { id: ch.uuid } : null });
      return id ? fromUuidSync(id) : null;
    } catch (err) { warn(err); return null; }
  }
  function statesOf(actor) {
    const none = normStates({});
    if (!actor || !P) return none;
    try {
      const s = P.states(actor, P.stats(actor), critsOf(actor), actor.statuses ?? new Set());
      if (!effectOn("broken")) { s.broken = false; s.dying = false; s.dead = false; }
      if (!effectOn("despair")) s.despair = false;
      if (!effectOn("low")) s.low = 0;
      return normStates(s);
    } catch (err) { warn(err); return none; }
  }
  function applyStates({ key, states }) {
    /* stale: the overlay was set by hand since (a preview, api.states), so it no longer shows worn.states: draw them even if equal */
    if (!worn.stale && key === worn.key && sameStates(states, worn.states)) return;
    const instant = key !== worn.key;        // another character worn now (a token selected): its states are there at once
    worn = { key, states };
    overlay.setStates(states, { instant: instant && STATES.some((s) => states[s]) });
    try { Hooks.callAll(HOOK_STATES, { actor: key, states: { ...states } }); } catch (err) { warn(err); }
  }
  function refreshStates() {
    clearTimeout(statesTimer);                     // this look at the states is newer than one held back for a blow
    const actor = wornActor();
    const key = keyOf(actor);
    const next = { key, states: statesOf(actor) };
    /* the blow first: a state the waiting moment brings comes in after that moment has played */
    if (key && key === worn.key && moments.waiting(key)) { heldStates = next; return; }
    heldStates = null;
    applyStates(next);
  }
  let refreshT = 0;
  const soon = () => { clearTimeout(refreshT); refreshT = setTimeout(refreshStates, 60); };

  /* ---------------- hooks ---------------- */
  Hooks.on("updateActor", (actor, changes, options, userId) => { try { if (changes?.system || changes?.items) changed(actor, userId); } catch (err) { warn(err); } });
  Hooks.on("updateToken", (doc, changes, options, userId) => { try { if (changes?.delta && doc.actor) changed(doc.actor, userId); } catch (err) { warn(err); } });
  /* roll messages of a character: the evidence that its next Resolve drop by the same user is a push / a power's cost */
  const rolled = (msg, userId) => {
    try {
      if (!msg?.rolls?.length) return;
      const k = keyOf(msg.speakerActor ?? null);
      if (!k) return;
      const t = performance.now(), list = (rolls.get(k) ?? []).filter((r) => t - r.at < SPEND.before + SPEND.after);
      list.push({ at: t, user: userId ?? msg.author?.id ?? null });
      rolls.set(k, list);
    } catch (err) { warn(err); }
  };
  Hooks.on("createChatMessage", (msg, options, userId) => { rolled(msg, userId); });
  Hooks.on("updateChatMessage", (msg, changes, options, userId) => { if (changes?.rolls) rolled(msg, userId); });
  Hooks.on("deleteChatMessage", (msg, options, userId) => { rolled(msg, userId); });
  Hooks.on("createItem", (item) => {
    try {
      const actor = item.parent;
      if (actor?.documentName !== "Actor" || !P?.include(actor)) return;
      const c = P.critOf?.(item, table);
      if (c) moments.crit(keyOf(actor), c.tier, { tokens: tokensOf(actor).map((t) => t.id) });
      soon();
    } catch (err) { warn(err); }
  });
  for (const h of ["deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "deleteActor", "updateUser"]) Hooks.on(h, () => { soon(); });
  Hooks.on("createToken", (doc) => { try { if (doc.actor) remember(doc.actor); soon(); } catch (err) { warn(err); } });
  Hooks.on("deleteToken", () => { soon(); });
  Hooks.on("controlToken", (token, on) => {
    try {
      const k = token?.actor?.uuid ?? null;
      if (on) lastControlled = k; else if (lastControlled === k) lastControlled = null;
      soon();
    } catch (err) { warn(err); }
  });
  /* canvasReady is a stoppable hook (Hooks.call): a block body, never a value */
  Hooks.on("canvasReady", () => { try { rememberAll(); overlay.place(); soon(); } catch (err) { warn(err); } });

  rememberAll();
  readTable();
  refreshStates();

  return {
    get preset() { return P; },
    setPreset(p) { P = p; table.read = false; table.byName.clear(); table.byId.clear(); rememberAll(); readTable(); refreshStates(); },
    /** work the worn states out again; force: the overlay was set by hand meanwhile (a preview ended), so draw them even if unchanged */
    refresh(opts) { if (opts?.force) worn = { ...worn, stale: true }; refreshStates(); },
    get worn() { return { ...worn, states: { ...worn.states } }; },
    critTable: () => ({ read: table.read, names: table.byName.size, ids: table.byId.size }),
    record: (uuid) => record.get(uuid) ?? null,
    moments
  };
}
