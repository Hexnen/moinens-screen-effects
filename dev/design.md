# Moinen's Screen Effects: design note (v0.1.0, 2026-12-06)

Owner decisions this module follows: `Data/dev-shared/proposals/moinens-screen-effects.md` (decisions 1-5). In short:
- Resolve gets a darker vignette instead of the plus-ultra glass cracks (decision 1).
- plus-ultra gore blood stays as legacy (decision 2).
- Everything else that reacts to Health / Resolve stays. This module plays AFTER it, never over it (decision 4).

## What it is
- A full-screen effect on a player's OWN screen for harm to their OWN character.
- It covers the map area only: it is placed right after `#board` at the board's z-index, inset by the sidebar width.
  It is never over the sidebar, chat, hotbar, controls, sheets or windows.
- The centre of the screen is protected: a "keep" ellipse that the effect does not darken.

## Architecture
| layer | files | notes |
|---|---|---|
| pure core | `core/envelope.mjs`, `core/moments.mjs`, `core/audience.mjs` | No Foundry. Node-tested. |
| presets | `presets/invincible.mjs`, `presets/hitpoints.mjs`, `presets/index.mjs` | `api.registerPreset` adds a system. |
| renderer | `render/worker.mjs`, `render/shader.mjs`, `render/overlay.mjs` | See below. |
| Foundry | `foundry/watch.mjs`, `foundry/sequence.mjs`, `foundry/settings.mjs` | Hooks, timing, settings. |
| UI | `ui/config.mjs`, `templates/effects.hbs` | "Choose effects" window. |

Pure core:
- envelope: every effect is a pure function of time, as layers (ink, red, drain, lids) combined by max.
- moments: groups one blow's Health drop, crit item and Resolve drop into ONE moment.
- audience: who sees what.

Renderer:
- WebGL2 runs in a module worker on an OffscreenCanvas, so nothing runs on the main thread.
- The shader outputs a multiply factor. `#mse-canvas` is a root-level element with `mix-blend-mode: multiply`.
- The colour drain is CSS `backdrop-filter` on an edge-masked div.
- Fallback: if the worker or WebGL fails (or takes over 15 s), CSS gradients are used.

Foundry side: no sockets, nothing written. Every seat watches the same document changes:
- `updateActor`;
- `updateToken` delta (unlinked tokens);
- `createItem` (crit);
- statuses, items, control and user changes (lasting states).

## Effects (Invincible preset)
| effect | trigger (book / system rules) | look | clip |
|---|---|---|---|
| Obrażenia (hit) | `system.derived.health.value` drops | See note 1. | `dev/shots/hit-light.webm`, `hit-heavy.webm` |
| Rana krytyczna (crit) | a `criticalInjury` Item is created | See note 2. | `crit-wound.webm`, `crit-lethal.webm` |
| Złamany (broken) | Health 0 | See note 3. | `broken.webm` |
| (dying) | broken + a lethal crit (10-11, not stabilized) | Stronger broken vignette, faster heartbeat. | `crit-lethal.webm` (ends in it) |
| (dead) | "dead" status, or a fatal crit (12+) | Full grayscale, heavy dark vignette, lids. Still. | `dead.webm` |
| Stres (stress) | `system.derived.resolve.value` drops | See note 4. | `stress.webm` |
| Wyczerpany stresem (despair) | Resolve 0 and not dead | See note 5. | `despair.webm`, `broken-despair.webm` |

Notes to the table:
1. Hit: dark crimson rim with vessels, aimed at the hit token. It is stronger with the loss: strength = 0.22 + 0.78·sqrt(1.25·frac), where frac = max(loss/max, 0.5·loss/prev). A heavy blow adds a second thud. The rim recedes to the edge.
2. Crit: a short black ink tunnel plus a deep red rim. There are 2-4 thuds by tier (scratch / wound / grave / lethal / fatal); the deep tunnel has a soft edge.
3. Broken: a lasting dark-red vignette, a slow heartbeat (period 1.45 s), and the colour drained at the edges.
4. Stress: a cold, dark pull from the edges. It is transient.
5. Despair: a lasting cold, smoky dark vignette, slightly restless. This is the owner's "darker vignette" that replaces the cracks.

Other clips:
- `volley.webm`: three blows inside one second merge.
- `hit-heavy-safe.webm`: photosensitive mode.
- `crit-calm.webm`: reduced motion.
- `recover.webm`: states fading out.

Other presets:
- Minions: Health = members left, a hit per member lost, no crits, no Resolve.
- Challenge actors are excluded (they reuse Health/Resolve as CR/TL).
- Vehicles are excluded (see pending decision 1).
- Generic `hitpoints` preset: any system with `system.attributes.hp` (dnd5e, pf2e, ...): hit, broken (hp 0), dying (dnd5e failed death saves), dead (status).

## Coexistence and timing
- A moment waits for the blow to be shown, then plays:
  1. When plus-ultra token reactions are on (`invincible-plus-ultra.tokenReactEnabled`), wait for its `invincible-plus-ultra.tokenReact` hook with phase "hit" for these tokens. It waits at most 3200 ms.
  2. Then poll `MoinenLetters.engine().impact.busy` until LETR impact frames are done. It waits at most 1500 ms, polling every 40 ms.
- A state that the same blow brings (broken, dying) waits until that moment has played (+350 ms). So the blow lands first, then the vignette.
- The following are not touched; the effect is under every window and over the map only:
  - token animations, party cards, combat bar, action camera;
  - moinen-maps death styles;
  - chat cards.
- World setting `afterReactions` (default on) can turn the waiting off.

## Settings
World (GM):
- `enabled`;
- `audience`: owners / owners + GM / everyone who can see the token;
- `preset`: auto / invincible / hitpoints / none;
- `afterReactions`;
- `tableOff`: effects off for the whole table.

Client (each player):
- `show`;
- `intensity` (0.2-1);
- `calm` (fade-only, frozen noise);
- `drain` (colour drain on/off);
- `off`: effects off on this screen.

Settings menu "Choose effects": per effect, the table switch (GM), this screen's switch, and a Preview button (local only).

Accessibility:
- Foundry `core.photosensitiveMode` → safe rules: slow smooth attack, at most one weak thud, ceiling 0.7, blows merged within 1 s, duller red.
- OS `prefers-reduced-motion` → calm rules.
- Both are read live.

Lasting states follow the WORN character:
- the controlled token the seat owns;
- else the last controlled one;
- else the user's character.
- GM: only with audience ≠ owners, and only for a controlled token.

## Performance
- Idle cost: zero. The worker's rAF loop runs only while something is visible. It runs at 30 fps for states and 20 fps when calm.
- The context and shader are built in the worker at an idle moment after `ready`, with a warm draw.
- On the main thread there is only a postMessage per event, plus the CSS drain animation.
- The canvas is capped at 1280 px wide.

## Provisional choices (mine, owner may change)
- Default audience: "owners". The GM sees nothing unless they pick owners + GM.
- Lethal crit = "dying" look. A fatal crit or the "dead" status = "dead" look.
- Stress plays only for Resolve drops. A Resolve gain plays nothing.
- No caption or text on screen. The effect is purely visual: LETR and chat already say what happened.

## Pending owner decisions
1. Vehicles: excluded now. Should a vehicle's Health drop shake the driver's screen?
2. Pushing (a chosen Resolve spend) uses the same stress pull as stress taken. Should it get a lighter look, or none?
3. A persistent low-Health heartbeat (e.g. Health ≤ 25 %) before broken? Not built.
4. GM view: should the GM see every effect for any token they control, without the audience setting?
5. A short injury name on screen during a crit (e.g. "Przebity")? Not built.
6. Removal of the plus-ultra goreCracks and the sheet cracks (decision 1) is a plus-ultra task. It is not done here: the orchestrator assigns it.
7. The wait for the token reaction (max 3200 ms) and for LETR (max 1500 ms): is the delay acceptable at the table?
8. Minions: one hit per member lost. Should it be quieter for minion groups?

## Verified vs not
- Verified offline (headless Edge + manual clock, real worker/WebGL path): every clip above, the multiply look, the safe and calm modes, volley merging, state fade in/out.
- Verified by tests: 39 node tests (envelope, audience, presets, moments, static/i18n).
- Not yet verified live: see the hand-off report (Foundry hooks on a lane, plus-ultra/LETR sequencing, perf numbers in Foundry, Firefox/Safari, the CSS fallback look).
