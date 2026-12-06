# Attribution

Moinen's Screen Effects is based on **Dxcufgb's screen effects** by Dxcufgb
(https://github.com/dxcufgb/FoundryVTT-screen-effects), released under the MIT License:

> MIT License
>
> Copyright (c) 2026 Dxcufgb
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

What comes from it (adapted):

- the overlay placed right after `#board` with the board's stacking level, under Foundry's interface, pointer-events off,
  and stopped at the sidebar's content (`scripts/render/overlay.mjs`: `place`, `watchSidebar`);
- whose effects a seat wears: the newest controlled token the user owns, else the user's assigned character, preferring that
  character's token on the scene (`scripts/core/audience.mjs` `wornBy`, `scripts/foundry/watch.mjs` `wornActor`);
- the generic hit-point reading (`system.attributes.hp`, `effectiveMax` or `max + tempmax`) and the "dead" status
  (`scripts/presets/hitpoints.mjs`);
- the "Choose effects" window's shape: one row per effect with a switch and a preview button (`scripts/ui/config.mjs`,
  `templates/effects.hbs`);
- the colour drain as a CSS backdrop filter on the map, edge-masked, and the rules that strength and reduced motion apply to
  every effect.

The effects themselves (the shader, the event and state timing, the presets for Invincible, the sequencing after token
reactions and impact frames) are this module's own.
