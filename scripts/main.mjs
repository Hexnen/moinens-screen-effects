/* Moinen's Screen Effects (moinens-screen-effects), Foundry VTT v14.
   Full-screen effects on a player's own screen for their own character's harm: a blow (damage), a critical injury, broken / dying /
   dead, stress and running out of Resolve. System-agnostic at the core (core/, render/), with presets per system (presets/: Invincible,
   and a generic hit-point one). Based on dxcufgb's "Dxcufgb's screen effects" (MIT, see ATTRIBUTION.md).

   API: game.modules.get("moinens-screen-effects").api
     .preview(effect)                  play one effect here (hit, crit, low, broken, dying, dead, stress, push, despair)
     .play({ kind, strength, tier, minor })   one moment here (kind hit | crit | stress | push; strength 0..1; tier for crit; minor: a
                                       minion group's quieter hit)
     .states({ low, broken, dying, dead, despair }, ms?)   show lasting states here (low 0..1; for ms, then back to the worn one's own)
     .registerPreset(preset)           add a system (presets/index.mjs names what a preset needs)
     .probe()                          renderer and watcher facts (dev)
   Hooks: "moinensScreenEffects.moment" { actor, kind, strength, tier, shown }, "moinensScreenEffects.states" { actor, states }. */
import { MOD, LOG, EFFECTS } from "./consts.mjs";
import { registerSettings, get, photosensitive, osReduced } from "./foundry/settings.mjs";
import { createOverlay } from "./render/overlay.mjs";
import { createSequencer } from "./foundry/sequence.mjs";
import { createWatch } from "./foundry/watch.mjs";
import { pickPreset, registerPreset, presetIds } from "./presets/index.mjs";
import { TIERS, KINDS } from "./core/envelope.mjs";
import { makeConfig } from "./ui/config.mjs";

let overlay = null, watch = null, sequencer = null, previewTimer = 0;
const preset = () => (get("enabled", true) ? pickPreset(game.system?.id, get("preset", "auto")) : null);

function prefs() {
  return {
    safe: photosensitive(),
    calm: !!get("calm", false) || osReduced(),
    master: Math.min(1, Math.max(0, Number(get("intensity", 1)) || 0)),
    drain: !!get("drain", true)
  };
}
function onSetting() {
  try {
    overlay?.setPrefs(prefs());
    if (watch && watch.preset !== preset()) watch.setPreset(preset());
    watch?.refresh();
  } catch (err) { console.warn(LOG, err); }
}

const PREVIEW = {
  hit: () => overlay.play({ kind: "hit", strength: 0.8 }),
  crit: () => overlay.play({ kind: "crit", tier: "grave", strength: 0.9 }),
  stress: () => overlay.play({ kind: "stress", strength: 0.7 }),
  push: () => overlay.play({ kind: "push", strength: 0.5 }),
  low: () => showStates({ low: 0.8 }, 6000),
  broken: () => showStates({ broken: true }, 5000),
  dying: () => showStates({ dying: true }, 5000),
  dead: () => showStates({ dead: true }, 5000),
  despair: () => showStates({ despair: true }, 5000)
};
function showStates(s, ms = 5000) {
  if (!overlay) return;
  clearTimeout(previewTimer);
  overlay.setStates(s);
  /* back to the worn character's own: the overlay no longer shows what the watcher last drew, so the refresh is forced */
  if (ms > 0) previewTimer = setTimeout(() => { overlay.setStates({}); watch?.refresh({ force: true }); }, ms);
}
function preview(id) {
  if (!overlay) return false;
  const f = PREVIEW[id];
  if (!f) return false;
  f();
  return true;
}

Hooks.once("init", () => {
  registerSettings(onSetting);
  const mod = game.modules.get(MOD);
  if (mod) mod.api = {
    preview,
    play: (ev) => overlay?.play({ kind: KINDS.includes(ev?.kind) ? ev.kind : "hit", strength: Number(ev?.strength ?? 0.6), tier: TIERS.includes(ev?.tier) ? ev.tier : "wound", minor: !!ev?.minor, focus: ev?.focus }),
    states: showStates,
    registerPreset: (p) => { const id = registerPreset(p); onSetting(); return id; },
    presets: presetIds,
    effects: [...EFFECTS],
    probe: async () => ({ mode: overlay?.mode ?? null, active: overlay?.active ?? false, failWhy: overlay?.failWhy ?? null, link: overlay?.link ?? null, red: overlay?.red ?? null, prefs: prefs(),
      preset: watch?.preset?.id ?? null, worn: watch?.worn ?? null, critTable: watch?.critTable?.() ?? null, sequencer: sequencer?.pending ?? 0, renderer: await overlay?.probe?.() })
  };
  game.settings.registerMenu(MOD, "effectsMenu", {
    name: "MSE.Menu.Name", label: "MSE.Menu.Label", hint: "MSE.Menu.Hint", icon: "fa-solid fa-eye", restricted: false,
    type: makeConfig({ preset, preview })
  });
});

Hooks.once("ready", () => {
  try {
    overlay = createOverlay({ prefs: prefs() });
    overlay.setPrefs(prefs());
    sequencer = createSequencer({ enabled: () => !!get("afterReactions", true) });
    watch = createWatch({ overlay, sequencer, preset: preset() });
    /* the renderer starts in an idle moment after the page is up (its context and shader are made in the worker, off this thread) */
    (globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 1)))(() => {
      overlay.start().then((mode) => { if (mode !== "gl") console.info(LOG, `renderer: ${mode} (${overlay.failWhy})`); watch.refresh(); sequencer.warm(); });
    }, { timeout: 3000 });
    /* the seat's own accessibility signals, live */
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.addEventListener?.("change", onSetting);
    Hooks.on("clientSettingChanged", (key) => { if (key === "core.photosensitiveMode") onSetting(); });
  } catch (err) { console.warn(LOG, "start failed", err); }
});
