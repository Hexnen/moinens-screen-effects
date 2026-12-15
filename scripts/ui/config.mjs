/* Moinen's Screen Effects: the "Choose effects" window. One row per effect of this world's preset: the table's switch (the GM
   changes it, a player sees it), this screen's switch, and a preview that plays the effect here only (nothing is sent to anyone). */
import { MOD, EFFECTS } from "../consts.mjs";
import { get } from "../foundry/settings.mjs";
import { applyToggles } from "../core/toggles.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export function makeConfig({ preset, preview }) {
  return class EffectsConfig extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: "mse-effects-config",
      tag: "form",
      classes: ["mse-config"],
      window: { title: "MSE.Menu.Name", icon: "fa-solid fa-eye" },
      position: { width: 480, height: "auto" },
      form: { handler: EffectsConfig.#onSubmit, closeOnSubmit: true },
      actions: { preview: EffectsConfig.#onPreview }
    };
    static PARTS = { form: { template: `modules/${MOD}/templates/effects.hbs` } };

    async _prepareContext() {
      const P = preset();
      const tableOff = new Set(get("tableOff", []) ?? []), off = new Set(get("off", []) ?? []);
      /* what the switches showed when drawn: Save applies only the ones flipped since (another GM's change meanwhile stays) */
      this._drawn = { tableOff: [...tableOff], off: [...off] };
      const has = (id) => (id === "crit" ? P?.has?.crit : id === "stress" || id === "push" ? P?.has?.stress : id === "despair" ? P?.has?.despair : !!P);
      return {
        gm: !!game.user?.isGM,
        preset: P ? game.i18n.localize(P.label ?? P.id) : game.i18n.localize("MSE.Preset.None"),
        effects: EFFECTS.filter(has).map((id) => ({
          id,
          label: game.i18n.localize(P?.labels?.[id] ?? `MSE.Effect.${id}`),
          hint: game.i18n.localize(`MSE.EffectHint.${id}`),
          table: !tableOff.has(id),
          mine: !off.has(id)
        }))
      };
    }

    static async #onSubmit(event, form, formData) {
      const d = formData.object;
      const val = (part, id) => !!(d[`${part}.${id}`] ?? d[part]?.[id] ?? form.querySelector(`[name="${part}.${id}"]`)?.checked);
      const shown = EFFECTS.filter((id) => form.querySelector(`[name="mine.${id}"]`));
      const drawn = this._drawn ?? { tableOff: get("tableOff", []) ?? [], off: get("off", []) ?? [] };
      await game.settings.set(MOD, "off", applyToggles(get("off", []) ?? [], shown, drawn.off, shown.filter((id) => !val("mine", id))));
      if (game.user?.isGM) await game.settings.set(MOD, "tableOff", applyToggles(get("tableOff", []) ?? [], shown, drawn.tableOff, shown.filter((id) => !val("table", id))));
    }
    static #onPreview(event, target) { preview(target.dataset.effect); }
  };
}
