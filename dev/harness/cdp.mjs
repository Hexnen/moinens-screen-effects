// Moinen's Screen Effects dev: a headless Edge driven over CDP (shared by record.mjs and live.mjs). Own temp profile, closed at the end.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

export const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class CDP {
  constructor(ws) { this.ws = ws; this.n = 0; this.wait = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && this.wait.has(m.id)) { const w = this.wait.get(m.id); this.wait.delete(m.id); m.error ? w.rej(new Error(JSON.stringify(m.error))) : w.res(m.result); } }; }
  send(method, params = {}) { const id = ++this.n; this.ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => this.wait.set(id, { res, rej })); }
  async eval(expr) { const r = await this.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; }
}

/* start a headless Edge, return { cdp, close } */
export async function openEdge({ dbg, w, h }) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "mse-edge-"));
  const br = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${dbg}`, `--user-data-dir=${prof}`, `--window-size=${w},${h}`, "--hide-scrollbars", "--mute-audio", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--force-device-scale-factor=1", "--ignore-gpu-blocklist", "about:blank"], { stdio: "ignore" });
  let ws = null;
  const close = async () => {
    try { ws?.close(); } catch { /* gone */ }
    br.kill();
    /* on Windows the spawned msedge.exe hands over to a new browser process and the kill misses it: its whole tree stayed (logged in
       to the lane, dozens of processes after a few runs). End every process of THIS run's own profile. */
    if (process.platform === "win32") spawnSync("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${path.basename(prof)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { stdio: "ignore" });
    await sleep(500);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch { /* the browser may still hold a file */ }
  };
  try {
    let list = null;
    for (let i = 0; i < 60 && !list; i++) { await sleep(250); try { list = await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json(); } catch { /* starting */ } }
    const page = list.find((p) => p.type === "page");
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const cdp = new CDP(ws);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    return { cdp, close };
  } catch (err) { await close(); throw err; }
}
