# Moinen's Screen Effects

Full-screen effects on a player's own screen for their own character's harm (Foundry VTT v14):
a blow, a critical injury, low Health (a heartbeat), broken / dying / dead, stress, pushing (a lighter look), and running out of Resolve.
The GM also sees the effects of the tokens they control (a world setting, on by default).
Presets: Invincible (Health, Resolve, critical injuries) and a generic hit-point one (`system.attributes.hp`).

Settings: Game Settings, Moinen's Screen Effects (the table's and this screen's), plus "Choose effects" (switches and previews).
API: `game.modules.get("moinens-screen-effects").api` (see `scripts/main.mjs`).

Based on [Dxcufgb's screen effects](https://github.com/dxcufgb/FoundryVTT-screen-effects) (MIT); see ATTRIBUTION.md.
