# Moinen's Screen Effects

[![Foundry VTT v14](https://img.shields.io/badge/Foundry_VTT-v14-f06a2f)](https://foundryvtt.com)
[![Latest release](https://img.shields.io/github/v/release/Hexnen/moinens-screen-effects?label=release)](https://github.com/Hexnen/moinens-screen-effects/releases/latest)

When your character gets hurt, your screen feels it: the edges darken in blood red as a blow lands, a critical injury
hits like a shock, a broken character's view goes heavy and grey. Each player sees the effects of their own character
only. Everything is drawn under Foundry's interface, so no button is ever covered.

![A blow landing: the edges of the map darken in blood red](docs/images/hit.webp)
<sub>A heavy blow, one frame drawn by the module's own renderer. The sidebar and controls stay clear.</sub>

## Features

| | |
|---|---|
| **Damage** | The edges darken in blood red; the bigger the loss, the deeper and longer |
| **Critical injury** | The dark closes in, the colour drains, the heart thuds; worse injuries last longer |
| **Low Health** | A faint heartbeat at the edges that grows with every point lost |
| **Down, dying, dead** | A heavy vignette with a slow heartbeat; a weak, uneven heart while dying; grey and dark when dead |
| **Stress and pushing** | A cold dark pulls in from the edges; spending Resolve by choice gives a lighter pull |
| **No Resolve left** | A darker, colder vignette that breathes slowly while it lasts |
| **Per-screen control** | Every player sets the strength, reduced motion and colour drain for their own screen |

## The effects

![Critical injury and broken states](docs/images/states.webp)
<sub>Left: a critical injury. Right: a lasting state, here no Resolve left.</sub>

Moments (damage, critical injury, stress, pushing) play once and fade. Lasting states (low Health, down, dying, dead,
no Resolve) stay while the character is in that state.

The module reads harm through a **preset** per game system:

| Preset | Reads |
|---|---|
| **Invincible** | Health, Resolve, critical injuries, broken / dying / dead, stress, Resolve spent on a roll (pushing), Resolve 0 ("Stressed out") |
| **Hit points (generic)** | `system.attributes.hp`: damage, low hit points, down (0 HP), dying (failed death saves), dead (Foundry's "dead" status) |

**Automatic** picks the preset made for your system, else the hit-point one.

## Choosing effects

![The Choose effects window](docs/images/choose-effects.webp)
<sub>**Choose effects**: the GM's switch for the table, your switch for this screen, and a preview of each effect.</sub>

Open it from **Configure Settings → Moinen's Screen Effects → Choose effects**. A preview plays on your screen only;
nothing is sent to anyone.

**Table settings (GM)**: on or off for the table, **Who sees them** (the character's players; also the GM; or everyone
who sees the token), whether the GM sees the effects of the tokens they control, the game system preset, and **After
the blow** (wait for token reactions and impact frames from Invincible Plus Ultra).

**This screen (everyone)**: **Show on this screen**, **Strength**, **Reduce motion** (effects only fade in and out; also
on when your operating system asks for reduced motion) and **Drain the map's colour**.

## Installation

In Foundry: **Add-on Modules → Install Module**, paste this manifest URL and click **Install**:

```
https://github.com/Hexnen/moinens-screen-effects/releases/latest/download/module.json
```

**Requirements**

- Foundry VTT **v14**.
- A system with a preset: Invincible, or any system with `system.attributes.hp` (for example D&D 5e).
- A browser with WebGL2 and workers draws the full look; without them a simpler CSS look stands in.

## Getting started

1. Enable **Moinen's Screen Effects** in your world.
2. Give each player a character (or let them control their token).
3. Open **Choose effects** and press **Preview** on a few rows to see what your players will see.
4. Play: the effects follow the characters' sheets on their own.

## For module developers

`game.modules.get("moinens-screen-effects").api` can preview an effect, play one moment or show lasting states on this
screen, and register a preset for another system. The calls are listed at the top of
[scripts/main.mjs](scripts/main.mjs); the hooks `moinensScreenEffects.moment` and `moinensScreenEffects.states` report
what was shown.

Interface languages: English and Polish.

## Credits

Based on [Dxcufgb's screen effects](https://github.com/dxcufgb/FoundryVTT-screen-effects) (MIT): what was taken and
adapted is listed in [ATTRIBUTION.md](ATTRIBUTION.md). Licence: [MIT](LICENSE).

Made by Moinen. Bugs and ideas: [issues](https://github.com/Hexnen/moinens-screen-effects/issues).
