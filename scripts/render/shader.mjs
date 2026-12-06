/* Moinen's Screen Effects: the ONE shader (WebGL2, GLSL ES 3.00) that draws every layer of every effect in one full-screen pass.
   It writes a MULTIPLY factor per channel (1 = the map unchanged): the canvas is blended with `mix-blend-mode: multiply` while it
   shows, so the effects only ever darken and tint what is under them. Nothing is added: no washed-out pink haze over light ground,
   no flash, and the map's own detail stays visible through the colour (like seeing through blood or closing eyes).
     ink   smoky darkness from the edges: domain-warped fbm drifting slowly, darker filaments; cold (blue-black, stress) or neutral
     red   the pain rim: a deep crimson edge, darker toward the screen's border, with branching vessels that grow inward (ridged noise
           in polar coordinates, so they run from the edge toward the middle and fork); `thud` shoves the rim in and darkens it;
           biased toward the struck token's side of the screen (uFocus)
     lids  heavier top and bottom (a drooping, blinking look while broken / dying / dead)
   The middle of the screen stays readable: everything is held back inside a central ellipse (a dead hero's screen less so).
   A photosensitive seat (uSafe) gets a duller, browner red. Dithered against banding.

   TWO PASSES of the same program (uPass), each on its own canvas (render/worker.mjs, render/overlay.mjs):
     0  the multiply factor above (ink, red, lids), on #mse-canvas (mix-blend-mode: multiply);
     1  the RED RIM again as a premultiplied blood-red colour with alpha, on #mse-canvas-red (normal blending, over pass 0).
   Multiply only darkens: over a dark night map a red factor turns the dark ground darker but not red, so the rim read as plain
   darkening (owner, 2026-12-06 live check). Pass 1 lays the same rim's own red over it, so the hit reads RED on dark and bright
   maps alike; it brings colour, not darkness (its alpha is a fraction of the rim's, so the rim's size, timing and darkening stay
   those of pass 0). Pass 1 skips the ink. */

/** pass 1's alpha as a fraction of the rim's strength (tuned on a dark night map: red shows, the rim does not grow) */
export const RED_OVER = 0.5;

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const FRAG = `#version 300 es
precision highp float;
out vec4 fragColor;
uniform vec2 uRes;
uniform float uTime;
uniform vec4 uInk;     // amp, reach, cold, agitation
uniform vec4 uRed;     // amp, reach, thud, hot (hot = how hard the thud shoves)
uniform vec4 uMisc;    // focus x, focus y (0..1, y down), lids, dead
uniform vec4 uOpt;     // safe, master, seed, frozen
uniform float uPass;   // 0 multiply factor, 1 the red rim's own colour (premultiplied, normal blending)

const float RED_OVER = ${RED_OVER.toFixed(3)}; // how much of the rim's own red lies over the multiply pass (0..1)
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
const mat2 ROT = mat2(0.8, -0.6, 0.6, 0.8);
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = ROT * p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
// branching lines: the sharp creases of |noise|, a thick trunk scale and two finer ones; depth (0 tip .. 1 border) thins them out
// toward their tips and keeps the finer forks near the border
float vessels(vec2 p, float depth) {
  float v = 0.0, a = 1.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float n = abs(noise(p) * 2.0 - 1.0);
    float wdt = (0.06 - 0.014 * fi) * (0.45 + 0.75 * depth);
    float on = smoothstep(0.18 + 0.28 * fi, 0.55 + 0.25 * fi, depth);
    v = max(v, a * on * (1.0 - smoothstep(0.0, wdt, n)));
    p = mat2(0.94, -0.34, 0.34, 0.94) * p * vec2(2.1, 1.7) + vec2(3.7, 1.3);
    a *= 0.75;
  }
  return v;
}
// 0 in the middle, 1 at the middle of each screen edge, ~1.3 in the corners (hugs a wide screen better than a circle)
float edgeOf(vec2 n) { return pow(pow(abs(n.x), 2.6) + pow(abs(n.y), 2.6), 1.0 / 2.6); }

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  uv.y = 1.0 - uv.y;                                   // y down, like the page
  float aspect = uRes.x / uRes.y;
  vec2 n = uv * 2.0 - 1.0;
  vec2 p = vec2(n.x * aspect, n.y);
  float t = uTime, seed = uOpt.z, safe = uOpt.x;
  float lids = uMisc.z, dead = uMisc.w;

  float e = edgeOf(n);
  float eL = max(e, abs(n.y) * (1.0 + 1.6 * lids) - 0.55 * lids);   // lids: the top and bottom come in first

  vec3 M = vec3(1.0);
  if (uPass < 0.5) {
  // ---- ink: smoke that closes in from the edges ----
  float agit = uInk.w;
  vec2 q = p * 1.35 + seed;
  vec2 w = vec2(fbm(q + vec2(0.0, t * (0.035 + 0.06 * agit))), fbm(q + vec2(5.2, 1.3) - t * (0.03 + 0.05 * agit)));
  float smoke = fbm(q * 1.25 + 2.2 * w + vec2(t * 0.02, -t * 0.015));
  float inner = mix(1.0, 0.15, uInk.y);                // reach: where the dark starts
  float eI = eL + (smoke - 0.45) * 0.3;
  float aI = smoothstep(inner, inner + 0.42 + 0.3 * uInk.y, eI);   // a deep tunnel gets a longer, softer edge (no spotlight ring)
  aI = aI * aI * (3.0 - 2.0 * aI);
  float fil = fbm(q * 3.1 + w * 2.4 + vec2(-t * 0.01, t * 0.012));
  fil = smoothstep(0.52, 0.78, fil) * smoothstep(inner - 0.2, inner + 0.3, eI);
  aI = clamp(max(aI, fil * 0.45) * uInk.x, 0.0, 0.96);
  vec3 inkTint = mix(vec3(0.10, 0.095, 0.10), vec3(0.06, 0.085, 0.15), uInk.z);
  M = mix(vec3(1.0), inkTint, aI);
  }

  // ---- red: the pain rim and its vessels ----
  vec2 f = (uMisc.xy * 2.0 - 1.0);
  vec2 nr = n - f * 0.3 * uRed.x;                       // the struck side of the screen comes in first
  float er = edgeOf(nr);
  float shove = uRed.z * (0.10 + 0.08 * uRed.w);
  float innerR = mix(1.08, 0.36, uRed.y) - shove;
  float wob = fbm(p * 1.7 + seed * 1.7 + vec2(0.0, t * 0.04)) - 0.5;
  float body = smoothstep(innerR, innerR + 0.42, er + wob * 0.26);
  body = body * body * (3.0 - 2.0 * body);
  // vessels in polar coordinates (angle around the middle x depth from the edge), stretched along the depth, so the creases run
  // from the border inward and fork; thicker and darker near the border, thinning out at their tips
  float ang = atan(nr.y, nr.x * aspect);
  vec2 pv = vec2(ang * 4.2 + seed + wob * 0.7, log(max(er, 0.05)) * 1.25 + wob * 0.3);
  float depth = smoothstep(innerR - 0.3, innerR + 0.55, er + wob * 0.22);
  float ves = vessels(pv, depth) * smoothstep(0.0, 0.25, depth);
  float aR = clamp(body * 0.9 + ves * 0.85 * (1.0 - body * 0.5), 0.0, 0.97) * uRed.x;
  // the colour: crimson at the front, deep blood-dark to the border; vessels darker; a thud darkens the whole rim for a beat
  float rim = smoothstep(innerR + 0.1, innerR + 0.62, er);
  // kept dark even at the front: a light, thin red over grey ground reads pink, a dark one reads as blood
  vec3 tint = mix(vec3(0.52, 0.075, 0.07), vec3(0.24, 0.012, 0.025), rim);
  tint = mix(tint, vec3(0.22, 0.008, 0.02), ves * 0.85);
  tint *= 1.0 - 0.3 * uRed.z;
  // photosensitive: a duller, browner red
  tint = mix(tint, vec3(dot(tint, vec3(0.5, 0.3, 0.2))) * vec3(1.15, 0.85, 0.75), 0.55 * safe);
  M *= mix(vec3(1.0), tint, aR);

  // the readable middle: held back inside a central ellipse (a dead hero's screen keeps less)
  float keep = mix(smoothstep(0.16, 0.62, e), smoothstep(0.0, 0.5, e) * 0.65 + 0.35, dead);
  float k = keep * uOpt.y;
  if (uPass > 0.5) {
    // the rim's own red: bright enough to show over near-black ground, deep toward the border and in the vessels, a beat darker
    // on a thud; a photosensitive seat gets the same dull brown as pass 0 and less of it
    vec3 glow = mix(vec3(0.58, 0.04, 0.05), vec3(0.2, 0.008, 0.018), rim);
    glow = mix(glow, vec3(0.17, 0.006, 0.014), ves * 0.7);
    glow *= 1.0 - 0.2 * uRed.z;
    glow = mix(glow, vec3(dot(glow, vec3(0.5, 0.3, 0.2))) * vec3(1.15, 0.85, 0.75), 0.55 * safe);
    float a = clamp(aR * k * RED_OVER * (1.0 - 0.35 * safe), 0.0, 1.0);
    fragColor = vec4(glow * a, a);
    return;
  }
  M = mix(vec3(1.0), M, k);
  // dither: one 8-bit step of noise against banding in the dark gradients
  M += (hash(gl_FragCoord.xy + fract(t) * 61.0 * (1.0 - uOpt.w)) - 0.5) / 255.0;
  fragColor = vec4(clamp(M, 0.0, 1.0), 1.0);
}`;
