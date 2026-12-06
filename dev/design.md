# Moinen's Screen Effects: design note (v0.1.0, 2026-12-06)

Owner decisions this module follows: `Data/dev-shared/proposals/moinens-screen-effects.md` (decisions 1-5 and 8). In short:
- Resolve gets a darker vignette instead of the plus-ultra glass cracks (decision 1).
- plus-ultra gore blood stays as legacy (decision 2).
- Everything else that reacts to Health / Resolve stays. This module plays AFTER it, never over it (decision 4).
- Decision 8 (2026-12-06, after the live check): see "Owner decisions of 2026-12-06" below.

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
- WebGL2 runs in a module worker on OffscreenCanvases, so nothing runs on the main thread.
- One shader, two passes (`uPass`), one canvas and context each:
  - pass 0 outputs a multiply factor. `#mse-canvas` is a root-level element with `mix-blend-mode: multiply`;
  - pass 1 outputs the red rim's own colour (premultiplied, alpha = `RED_OVER` 0.5 of the rim) on `#mse-canvas-red`, normal
    blending, over pass 0. Multiply alone cannot make dark ground red: on the live clips over a night map the hit read as plain
    darkening (owner, 2026-12-06). Pass 1 is drawn only while there is red; if its context fails, pass 0 alone is drawn.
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
| Obrażenia (hit) | `system.derived.health.value` drops | See note 1. | `dev/shots/hit-light.webm`, `hit-heavy.webm`, `hit-dark.webm`, `hit-heavy-dark.webm` |
| Rana krytyczna (crit) | a `criticalInjury` Item is created | See note 2. | `crit-wound.webm`, `crit-lethal.webm`, `crit-dark.webm` |
| Mało Zdrowia (low) | Health > 0 and at most 40 % of max | See note 6. | `low-health.webm`, `low-health-dark.webm`, `low-calm.webm`, `low-safe.webm` |
| Złamany (broken) | Health 0 | See note 3. | `broken.webm` |
| (dying) | broken + a lethal crit (10-11, not stabilized) | Stronger broken vignette, faster heartbeat. | `crit-lethal.webm` (ends in it) |
| (dead) | "dead" status, or a fatal crit (12+) | Full grayscale, heavy dark vignette, lids. Still. | `dead.webm` |
| Stres (stress) | `system.derived.resolve.value` drops (stress taken) | See note 4. | `stress.webm` |
| Forsowanie (push) | a Resolve drop that was chosen: a pushed roll, a power's cost | See note 7. | `push.webm`, `push-vs-stress.webm`, `push-safe.webm` |
| Wyczerpany stresem (despair) | Resolve 0 and not dead | See note 5. | `despair.webm`, `broken-despair.webm` |

Notes to the table:
1. Hit: dark crimson rim with vessels, aimed at the hit token. It is stronger with the loss: strength = 0.22 + 0.78·sqrt(1.25·frac), where frac = max(loss/max, 0.5·loss/prev). A heavy blow adds a second thud. The rim recedes to the edge.
2. Crit: a short black ink tunnel plus a deep red rim. There are 2-4 thuds by tier (scratch / wound / grave / lethal / fatal); the deep tunnel has a soft edge.
3. Broken: a lasting dark-red vignette, a slow heartbeat (period 1.45 s), and the colour drained at the edges.
4. Stress: a cold, dark pull from the edges. It is transient.
5. Despair: a lasting cold, smoky dark vignette, slightly restless. This is the owner's "darker vignette" that replaces the cracks.
6. Low Health: a lasting, subtle vignette with a dark-red rim and a heartbeat (period 1.05 s). Its level builds as Health falls
   (`core/envelope.mjs` `lowLevel`, `STATE_LOOK.low`): weaker than broken at every level. Calm seats: no beat. Photosensitive: a softer beat.
7. Push: the stress pull, lighter: about half the darkening, a smaller reach, shorter, less restless, no drain, no red.

Other clips:
- `volley.webm`: three blows inside one second merge.
- `hit-heavy-safe.webm`: photosensitive mode.
- `crit-calm.webm`: reduced motion.
- `recover.webm`: states fading out.

Other presets:
- Minions: Health = members left, no crits, no Resolve, no heartbeat. Quieter: members lost in one change are ONE minor hit
  (`MINOR`: 0.65 of a hit's peak, one soft thud, a short hold). Its strength grows a little per member (`MINION`: 0.2 + 0.05 per
  member after the first, at most 0.4). It stays under a hero's lightest hit (`minion.webm`). A minor hit merged with a full one is full.
- Challenge actors are excluded (they reuse Health/Resolve as CR/TL).
- Vehicles are excluded: a vehicle's Health drop never touches anyone's screen, the driver's included (owner, decision 8).
- Generic `hitpoints` preset: any system with `system.attributes.hp` (dnd5e, pf2e, ...): hit, low hp, broken (hp 0), dying (dnd5e failed death saves), dead (status).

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
- `gmControlled` (default on): the GM sees the effects of any token they control at that moment, whatever the audience, and wears its lasting states;
- `preset`: auto / invincible / hitpoints / none;
- `afterReactions`;
- `tableOff`: effects off for the whole table.

Client (each player):
- `show`;
- `intensity` (0.2-1);
- `calm` (fade-only, frozen noise);
- `drain` (colour drain on/off);
- `off`: effects off on this screen.

Settings menu "Choose effects": per effect (hit, crit, low, broken, stress, push, despair), the table switch (GM), this screen's
switch, and a Preview button (local only).

Accessibility:
- Foundry `core.photosensitiveMode` → safe rules: slow smooth attack, at most one weak thud, ceiling 0.7, blows merged within 1 s, duller
  red (both passes; pass 1 also lays a third less red over), a softer heartbeat.
- OS `prefers-reduced-motion` → calm rules.
- Both are read live.

Lasting states follow the WORN character:
- the controlled token the seat owns;
- else the last controlled one;
- else the user's character.
- GM: with `gmControlled` on, the newest controlled token of any character. Without it, only with audience ≠ owners, and only for a
  controlled token of a player's character.

## Performance
- Idle cost: zero. The worker's rAF loop runs only while something is visible. It runs at 30 fps for states and 20 fps when calm.
- The context and shader are built in the worker at an idle moment after `ready`, with a warm draw.
- On the main thread there is only a postMessage per event, plus the CSS drain animation.
- The canvas is capped at 1280 px wide.
- The red pass is a second full-screen draw while red shows (hits, crits, broken, dying, low). It skips the ink's noise. When no red
  shows, it is cleared once and not drawn again.

## Provisional choices (mine, owner may change)
- Default audience: "owners". Players see their own characters; the GM sees the tokens they control (decision 8).
- Lethal crit = "dying" look. A fatal crit or the "dead" status = "dead" look.
- Stress plays only for Resolve drops. A Resolve gain plays nothing.
- No caption or text on screen. The effect is purely visual: LETR and chat already say what happened (the owner confirmed it for
  crits in decision 8).
- Push vs stress taken (2026-12-06). The system writes both the same way: `actor.update` of `system.derived.resolve.value`, no
  options or flags. Pushing: `chatLog` `#pushRoll` / `#acceptRoll` → `helpers/rolls.mjs` `applyStress`. A power's cost:
  `roll-dialog`, `base-automation`. plus-ultra writes no push. So the drop itself cannot be told apart. The rule
  (`core/moments.mjs` `chosenSpend`): a Resolve drop is a push when the SAME user created, updated or deleted a roll chat message
  of that character from 10 s before the drop to 3 s after it. The 10 s covers Dice So Nice: a power's cost is written after the dice land.
  - Counted as a push: a pushed roll, an accepted roll's stress, a power's stress cost. The book's "chosen" Resolve uses (pushing, the
    voluntary stress of powers) are all of these.
  - Counted as stress taken: the GM writing stress into a player's sheet (another user), and any drop with no roll message near it.
  - Known miss: a player who rolls and then, within 10 s, lowers their own Resolve by hand for stress they were dealt gets the push look.
- Low-Health threshold (2026-12-06). The book and the system have no wound level above 0: Health 0 = broken is the only one
  (`checkIfBroken`); the Overconfident drawback's "half your Health" is not a wound rule. Chosen: the beat starts at 40 % of max
  (`LOW.start`), at level 0.45. It builds to full at the last point before broken. Examples:
  - max 6: 2 → 0.61, 1 → 1;
  - max 8: 3 → 0.50, 2 → 0.75, 1 → 1;
  - max 2 or less: never.
- GM and controlled tokens: "tokens they control" is taken literally: NPCs and minion groups too, not only player characters. The
  system's damage button applies damage to the GM's controlled tokens, so the GM sees the blows they deal to those targets.
  `gmControlled` off returns to the audience rule.
- Minion "quieter" values: `MINOR` and `MINION` above. A minion hit reads at about 40-50 % of a hero's lightest hit (edge darkening
  measured on `minion.webm`).

## Owner decisions of 2026-12-06 (proposal decision 8: made, implemented)
1. Vehicles: NO. A vehicle's Health drop does not affect the driver's screen. Vehicles stay excluded; the test
   `decisions.test.mjs` pins it.
2. Pushing: a LIGHTER look than stress. Kind `push`, note 7; telling it apart is a provisional rule (see "Provisional choices").
3. Low-Health heartbeat before broken: YES. State `low`, note 6; the threshold is provisional.
4. GM view: YES, with a switch. World setting `gmControlled`, default on.
5. Injury name on screen during a crit: NO. Nothing on screen is text; a test pins it.
6. Removal of the plus-ultra goreCracks / sheet cracks: a plus-ultra task (the orchestrator's; not this module). plus-ultra now
   switches its old screen blood drops off while this module is active.
7. The wait (token reaction <= 3200 ms, LETR <= 1500 ms): ACCEPTED, unchanged; a test pins the numbers.
8. Minions: QUIETER. Minor hit; see "Other presets".
9. A single hit stays as it is, not stronger. Its plan and layers are pinned against 0.1.0 (git 62f6ed3) by a test. Only its red
   became visible on dark maps, through the red pass (owner on the live clips: no red vignette, only old blood drops). It brings
   colour, not size or length. Before / after strips: `dev/shots/red-before-after/strip-*.jpg`, top row 0.1.0, bottom row now.

## Pending owner decisions
- None open from decision 8. The provisional choices above may be changed.

## Verified vs not
- Verified offline (headless Edge + manual clock, real worker/WebGL path): every clip above, the multiply look, the safe and calm modes, volley merging, state fade in/out.
- Verified by tests: 58 node tests (envelope, audience, presets, moments, static/i18n, decisions of 2026-12-06).
- Verified offline (2026-12-06): the red pass on a dark night map (a still of the live check, `dev/shots/dark-map.jpg`), the push,
  the low-Health heartbeat, minion hits, and every older clip re-recorded with the red pass.
- Not yet verified live: see the hand-off report (Foundry hooks on a lane, plus-ultra/LETR sequencing, perf numbers in Foundry, Firefox/Safari, the CSS fallback look).
