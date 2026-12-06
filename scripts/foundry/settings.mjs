/* Moinen's Screen Effects: the settings. The TABLE's (world, the GM sets them): on/off, who sees, the GM seeing the tokens they
   control, the preset, landing after the token reactions, the effects switched off for everyone. Each SCREEN's own (client): show here, strength, reduce motion, drain the colour,
   the effects switched off here. Foundry's photosensitive mode and the system's reduced-motion preference are read live as well. */
import { MOD } from "../consts.mjs";
import { AUDIENCES } from "../core/audience.mjs";
import { presetIds } from "../presets/index.mjs";

const B = foundry.data.fields;

export function registerSettings(onChange) {
  const reg = (key, o) => game.settings.register(MOD, key, { onChange, ...o });
  /* ---- the table's ---- */
  reg("enabled", { name: "MSE.Settings.Enabled.Name", hint: "MSE.Settings.Enabled.Hint", scope: "world", config: true, type: new B.BooleanField({ initial: true }) });
  reg("audience", {
    name: "MSE.Settings.Audience.Name", hint: "MSE.Settings.Audience.Hint", scope: "world", config: true,
    type: new B.StringField({ initial: "owners", choices: Object.fromEntries(AUDIENCES.map((a) => [a, `MSE.Settings.Audience.${a}`])) })
  });
  reg("preset", {
    name: "MSE.Settings.Preset.Name", hint: "MSE.Settings.Preset.Hint", scope: "world", config: true,
    type: new B.StringField({ initial: "auto", choices: { auto: "MSE.Preset.Auto", ...Object.fromEntries(presetIds().map((id) => [id, `MSE.Preset.${id}`])), none: "MSE.Preset.None" } })
  });
  reg("gmControlled", { name: "MSE.Settings.GmControlled.Name", hint: "MSE.Settings.GmControlled.Hint", scope: "world", config: true, type: new B.BooleanField({ initial: true }) });
  reg("afterReactions", { name: "MSE.Settings.AfterReactions.Name", hint: "MSE.Settings.AfterReactions.Hint", scope: "world", config: true, type: new B.BooleanField({ initial: true }) });
  reg("tableOff", { scope: "world", config: false, type: new B.ArrayField(new B.StringField(), { initial: [] }) });
  /* ---- this screen's ---- */
  reg("show", { name: "MSE.Settings.Show.Name", hint: "MSE.Settings.Show.Hint", scope: "client", config: true, type: new B.BooleanField({ initial: true }) });
  reg("intensity", { name: "MSE.Settings.Intensity.Name", hint: "MSE.Settings.Intensity.Hint", scope: "client", config: true, type: new B.NumberField({ initial: 1, min: 0.2, max: 1, step: 0.05 }) });
  reg("calm", { name: "MSE.Settings.Calm.Name", hint: "MSE.Settings.Calm.Hint", scope: "client", config: true, type: new B.BooleanField({ initial: false }) });
  reg("drain", { name: "MSE.Settings.Drain.Name", hint: "MSE.Settings.Drain.Hint", scope: "client", config: true, type: new B.BooleanField({ initial: true }) });
  reg("off", { scope: "client", config: false, type: new B.ArrayField(new B.StringField(), { initial: [] }) });
}

export const get = (key, fallback = null) => { try { return game.settings.get(MOD, key); } catch { return fallback; } };
export const photosensitive = () => { try { return game.settings.settings.has("core.photosensitiveMode") && !!game.settings.get("core", "photosensitiveMode"); } catch { return false; } };
export const osReduced = () => { try { return !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches; } catch { return false; } };
/** is effect `id` on for this seat (table on, screen on, neither switched it off)? */
export function effectOn(id) {
  if (!get("enabled", true) || !get("show", true)) return false;
  return !(get("tableOff", []) ?? []).includes(id) && !(get("off", []) ?? []).includes(id);
}
