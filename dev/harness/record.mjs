// Moinen's Screen Effects: OFFLINE recorder of the effects (no Foundry, no lane): headless Edge opens dev/harness/preview.html, the
// overlay runs on a MANUAL clock (every film frame drawn at its exact instant: smooth whatever the machine does), each frame is
// captured over CDP and piped into ffmpeg -> dev/shots/<name>.webm (960 px wide, VP9 2 Mbit/s) + <name>-sheet.jpg (a contact sheet).
//   node dev/harness/record.mjs [scenario ...]    (no argument: every scenario; `--list` lists them)
// Node 22 (global WebSocket), ffmpeg on PATH. Uses its own temp browser profile, closed at the end.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { serve } from "./serve.mjs";
import { openEdge, sleep } from "./cdp.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.resolve(HERE, "../shots");
const PORT = 30970, DBG = 9779, FPS = 30, W = 1600, H = 900;

/* a dark night map (a still of a live check, dev/shots/dark-map.jpg, not committed: dev/shots is ignored) with the struck token in the middle */
const DARK = "map=modules/moinens-screen-effects/dev/shots/dark-map.jpg&tok=none&fx=0.5&fy=0.5";
/* scenarios: q = preview query, dur ms, steps [{ at, play | states | label }] (focus "tok" = the token picture's place) */
const S = {
  "hit-light": { dur: 2600, steps: [{ at: 0, label: "Hit: light (1 of 8 Health)" }, { at: 300, play: { kind: "hit", strength: 0.32 } }] },
  "hit-heavy": { dur: 3400, steps: [{ at: 0, label: "Hit: heavy (5 of 8 Health)" }, { at: 300, play: { kind: "hit", strength: 0.9 } }] },
  "crit-wound": { dur: 4200, steps: [{ at: 0, label: "Critical injury: Beaten up! (4)" }, { at: 300, play: { kind: "crit", tier: "wound", strength: 0.7 } }] },
  "crit-lethal": { dur: 6200, steps: [{ at: 0, label: "Health 0 + Skewered! (11): crit, then dying" }, { at: 300, play: { kind: "crit", tier: "lethal", strength: 1 } }, { at: 900, states: { dying: true } }] },
  "broken": { dur: 6500, steps: [{ at: 0, label: "Broken (Health 0): lasting" }, { at: 200, play: { kind: "hit", strength: 0.75 } }, { at: 700, states: { broken: true } }] },
  "dead": { dur: 6000, steps: [{ at: 0, label: "Dead (Head crushed! 12)" }, { at: 200, play: { kind: "crit", tier: "fatal", strength: 1 } }, { at: 800, states: { dead: true } }] },
  "stress": { dur: 3600, steps: [{ at: 0, label: "Resolve drops (2 of 6)" }, { at: 300, play: { kind: "stress", strength: 0.55 } }] },
  "despair": { dur: 7000, steps: [{ at: 0, label: "Resolve 0: stressed out (lasting dark vignette)" }, { at: 200, play: { kind: "stress", strength: 0.7 } }, { at: 600, states: { despair: true } }] },
  "broken-despair": { dur: 6000, steps: [{ at: 0, label: "Broken + stressed out together" }, { at: 0, states: { broken: true, despair: true }, instant: true }, { at: 2500, play: { kind: "hit", strength: 0.6 } }] },
  "recover": { dur: 4200, steps: [{ at: 0, label: "Rally: broken ends (fade out)" }, { at: 0, states: { broken: true }, instant: true }, { at: 900, states: {} }] },
  "hit-heavy-safe": { q: "safe", dur: 3400, steps: [{ at: 0, label: "Photosensitive seat: heavy hit" }, { at: 300, play: { kind: "hit", strength: 0.9 } }] },
  "crit-calm": { q: "calm", dur: 4200, steps: [{ at: 0, label: "Reduced motion: crit (fade only)" }, { at: 300, play: { kind: "crit", tier: "grave", strength: 0.9 } }] },
  "hit-dark": { q: DARK, dur: 3000, steps: [{ at: 0, label: "Dark map: hit (2 of 8 Health)" }, { at: 300, play: { kind: "hit", strength: 0.5 } }] },
  "hit-heavy-dark": { q: DARK, dur: 3400, steps: [{ at: 0, label: "Dark map: heavy hit (5 of 8 Health)" }, { at: 300, play: { kind: "hit", strength: 0.9 } }] },
  "crit-dark": { q: DARK, dur: 4200, steps: [{ at: 0, label: "Dark map: critical injury (Beaten up! 4)" }, { at: 300, play: { kind: "crit", tier: "wound", strength: 0.7 } }] },
  "hit-heavy-safe-dark": { q: `safe&${DARK}`, dur: 3400, steps: [{ at: 0, label: "Dark map, photosensitive seat: heavy hit" }, { at: 300, play: { kind: "hit", strength: 0.9 } }] },
  "push": { dur: 3000, steps: [{ at: 0, label: "Pushing a roll: 1 stress spent by choice (lighter than stress)" }, { at: 300, play: { kind: "push", strength: 0.4 } }] },
  "push-vs-stress": { dur: 6200, steps: [{ at: 0, label: "Push (chosen): 2 of 6 Resolve" }, { at: 300, play: { kind: "push", strength: 0.55 } }, { at: 2900, label: "Stress taken: 2 of 6 Resolve" }, { at: 3100, play: { kind: "stress", strength: 0.55 } }] },
  "push-safe": { q: "safe", dur: 3000, steps: [{ at: 0, label: "Photosensitive seat: push" }, { at: 300, play: { kind: "push", strength: 0.55 } }] },
  "low-health": { dur: 9000, steps: [{ at: 0, label: "Low Health: 2 of 6 (heartbeat begins)" }, { at: 200, states: { low: 0.54 } }, { at: 4200, label: "Hit to 1 of 6: the beat grows" }, { at: 4400, play: { kind: "hit", strength: 0.4 } }, { at: 4600, states: { low: 1 } }] },
  "low-health-dark": { q: DARK, dur: 6000, steps: [{ at: 0, label: "Dark map: Health 1 of 6" }, { at: 0, states: { low: 1 }, instant: true }] },
  "low-calm": { q: "calm", dur: 5000, steps: [{ at: 0, label: "Reduced motion: Health 1 of 6 (no beat)" }, { at: 200, states: { low: 1 } }] },
  "low-safe": { q: "safe", dur: 5000, steps: [{ at: 0, label: "Photosensitive seat: Health 1 of 6 (softer beat)" }, { at: 0, states: { low: 1 }, instant: true }] },
  "minion": { dur: 6400, steps: [{ at: 0, label: "Minions: 1 member lost (minor hit)" }, { at: 300, play: { kind: "hit", strength: 0.2, minor: true } }, { at: 2100, label: "Minions: 4 members lost in one blow (one merged minor hit)" }, { at: 2300, play: { kind: "hit", strength: 0.35, minor: true } }, { at: 4100, label: "For scale: a hero's lightest hit (1 of 20 Health)" }, { at: 4300, play: { kind: "hit", strength: 0.26 } }] },
  "volley": { dur: 4200, steps: [{ at: 0, label: "Three blows inside a second (merged: max 2 arrivals/s)" }, { at: 300, play: { kind: "hit", strength: 0.4 } }, { at: 550, play: { kind: "hit", strength: 0.5 } }, { at: 1000, play: { kind: "hit", strength: 0.7 } }] }
};

async function record(cdp, name, sc) {
  const url = `http://127.0.0.1:${PORT}/?${sc.q ?? ""}`;
  await cdp.send("Page.navigate", { url });
  for (let i = 0; i < 100; i++) { await sleep(150); try { if (await cdp.eval("!!window.__mse")) break; } catch { /* loading */ } }
  const mode = await cdp.eval("window.__mse.ready");
  if (mode !== "gl") console.warn(`${name}: renderer fell back: ${await cdp.eval("window.__mse.ov.failWhy")}`);
  await cdp.eval("new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = getComputedStyle(document.getElementById('board')).backgroundImage.slice(5, -2); })");
  await sleep(300);
  await cdp.eval("window.__mse.ov.manual(true), 1");
  const out = path.join(SHOTS, `${name}.webm`);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", "-vf", "scale=960:-2", "-c:v", "libvpx-vp9", "-b:v", "2M", "-deadline", "good", "-cpu-used", "4", "-row-mt", "1", "-pix_fmt", "yuv420p", out], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((r) => ff.on("close", r));
  const steps = [...sc.steps];
  const frames = Math.round(sc.dur / 1000 * FPS);
  const stats = [];
  for (let i = 0; i <= frames; i++) {
    const t = Math.round(i * 1000 / FPS);
    while (steps.length && steps[0].at <= t) {
      const s = steps.shift();
      if (s.label) await cdp.eval(`window.__mse.label(${JSON.stringify(s.label)})`);
      if (s.play) await cdp.eval(`window.__mse.ov.play({ ...${JSON.stringify(s.play)}, focus: window.__mse.focus() }), 1`);
      if (s.states) await cdp.eval(`window.__mse.ov.setStates(${JSON.stringify(s.states)}, { instant: ${!!s.instant} }), 1`);
    }
    const z = await cdp.eval(`window.__mse.ov.tick(${t})`);
    if (z) stats.push(z);
    const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    ff.stdin.write(Buffer.from(shot.data, "base64"));
  }
  ff.stdin.end();
  await done;
  const sheet = path.join(SHOTS, `${name}-sheet.jpg`);
  await new Promise((r) => spawn("ffmpeg", ["-y", "-loglevel", "error", "-i", out, "-vf", `fps=${Math.max(1, Math.round(12 / (sc.dur / 1000)))},scale=480:-2,tile=4x3`, "-frames:v", "1", "-q:v", "3", sheet], { stdio: "inherit" }).on("close", r));
  const mb = (fs.statSync(out).size / 1048576).toFixed(2);
  if (process.env.MSE_Z) console.log(JSON.stringify(stats.at(-1)));
  console.log(`${name}: ${mode} ${frames + 1} frames -> ${out} (${mb} MB)`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--list")) { console.log(Object.keys(S).join("\n")); return; }
  const names = args.length ? args : Object.keys(S);
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serve(PORT);
  const ed = await openEdge({ dbg: DBG, w: W, h: H }).catch((e) => { srv.close(); throw e; });
  try {
    for (const n of names) { if (!S[n]) { console.warn(`no scenario ${n}`); continue; } await record(ed.cdp, n, S[n]); }
  } finally {
    await ed.close();
    srv.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
