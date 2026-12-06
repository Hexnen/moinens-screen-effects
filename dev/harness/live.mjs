// Moinen's Screen Effects dev: LIVE check on a test lane (default lane 8, world "invincible"; never port 30000).
//   node dev/harness/live.mjs [base=http://localhost:30008] [player="Test Gracz 1"]
// Hold the lane slot first (node C:/mmwt-ultra/slot.mjs take <name> --lane 8). One headless Edge; GM phase then player phase.
// GM: enables the module in the world if needed (then reloads), probes the renderer, picks a player-owned superhero with a token on
// the scene, drops its Health (moment hit), adds a critical injury from the book's table (crit), Health 0 (broken), Resolve 0
// (despair), with screenshots and the long tasks (>= 50 ms) seen meanwhile; everything is put back after. Player: logs in as the
// player, drops the same Health (as the owner), screenshot. Writes dev/shots/live-*.png and prints a JSON report.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openEdge, sleep } from "./cdp.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.resolve(HERE, "../shots");
const BASE = process.argv[2] ?? "http://localhost:30008";
const PLAYER = process.argv[3] ?? "Test Gracz 1";
if (/:30000\b/.test(BASE)) throw new Error("never the owner's Foundry (port 30000)");
const MOD = "moinens-screen-effects";
const report = { base: BASE, steps: [] };
const note = (k, v) => { report.steps.push({ k, v }); console.log(k, JSON.stringify(v)); };

/* every page: long tasks + the module's hooks, timed */
const OBSERVE = `(() => {
  window.__lt = []; window.__ev = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ at: Math.round(e.startTime), ms: Math.round(e.duration) }); }).observe({ type: "longtask", buffered: true }); } catch {}
  const wire = () => { if (!window.Hooks) return setTimeout(wire, 50);
    for (const h of ["moinensScreenEffects.moment", "moinensScreenEffects.states", "invincible-plus-ultra.tokenReact"])
      Hooks.on(h, (d) => { try { window.__ev.push({ h, t: Math.round(performance.now()), d: JSON.parse(JSON.stringify(d ?? null)) }); } catch { window.__ev.push({ h, t: Math.round(performance.now()) }); } });
  };
  wire();
})();`;

async function join(cdp, user) {
  await cdp.send("Page.navigate", { url: `${BASE}/join` });
  for (let i = 0; i < 80; i++) { await sleep(250); try { if (await cdp.eval("!!document.querySelector('select[name=userid]')")) break; } catch { /* loading */ } }
  await cdp.eval(`(() => { const s = document.querySelector('select[name=userid]'); const o = [...s.options].find((o) => o.textContent.trim() === ${JSON.stringify(user)}); s.value = o.value; document.querySelector('button[name=join]').click(); })()`);
  await ready(cdp);
}
async function ready(cdp) {
  const t0 = Date.now();
  for (let i = 0; i < 240; i++) { await sleep(250); try { if (await cdp.eval("!!(window.game?.ready && canvas?.ready !== false)")) break; } catch { /* navigating */ } }
  await sleep(2500);
  return Date.now() - t0;
}
async function shot(cdp, name) {
  const r = await cdp.send("Page.captureScreenshot", { format: "png" });
  const f = path.join(SHOTS, `live-${name}.png`);
  fs.writeFileSync(f, Buffer.from(r.data, "base64"));
  return f;
}
/* wait for a module hook after the mark, then shoot a bit later (the effect's peak) */
async function afterHook(cdp, mark, hook, name, delay = 350, max = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < max) {
    const ev = await cdp.eval(`window.__ev.filter((e) => e.t >= ${mark} && e.h === ${JSON.stringify(hook)})`);
    if (ev.length) { await sleep(delay); return { ev, shot: await shot(cdp, name) }; }
    await sleep(60);
  }
  return { ev: [], shot: await shot(cdp, name + "-nohook") };
}
const now = (cdp) => cdp.eval("Math.round(performance.now())");

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const { cdp, close } = await openEdge({ dbg: 9781, w: 1600, h: 900 });
  try {
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVE });
    /* ---------- GM ---------- */
    await join(cdp, "Gamemaster");
    const active = await cdp.eval(`!!game.modules.get("${MOD}")?.active`);
    if (!active) {
      const known = await cdp.eval(`!!game.modules.get("${MOD}")`);
      if (!known) throw new Error("the lane does not see the module (junction + server restart needed)");
      await cdp.eval(`(async () => { const c = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration")); c["${MOD}"] = true; await game.settings.set("core", "moduleConfiguration", c); })()`);
      note("enabled", true);
      await sleep(1000);
      await cdp.send("Page.reload");
      note("readyMs", await ready(cdp));
    }
    await sleep(1500);
    note("probe", await cdp.eval(`game.modules.get("${MOD}").api.probe()`));
    note("longTasksAtLoad", await cdp.eval("window.__lt"));

    const pick = await cdp.eval(`(() => {
      const pl = game.users.find((u) => u.name === ${JSON.stringify(PLAYER)});
      const ok = (a) => a.type === "superhero" && a.getActiveTokens().length;
      const a = game.actors.find((a) => ok(a) && pl && a.testUserPermission(pl, "OWNER")) ?? game.actors.find((a) => ok(a) && a.hasPlayerOwner) ?? game.actors.find(ok);
      if (!a) return null;
      const t = a.getActiveTokens()[0];
      return { id: a.id, uuid: a.uuid, name: a.name, linked: t.document.actorLink, playerOwns: !!(pl && a.testUserPermission(pl, "OWNER")),
        health: { ...a.system.derived.health }, resolve: { ...a.system.derived.resolve }, items: a.items.map((i) => i.id), statuses: [...a.statuses] };
    })()`);
    note("actor", pick);
    if (!pick) throw new Error("no superhero with a token on the scene");
    const A = `game.actors.get(${JSON.stringify(pick.id)})`;
    await cdp.eval(`(async () => { await game.settings.set("${MOD}", "audience", "ownersGm"); ${A}.getActiveTokens()[0].control({ releaseOthers: true }); canvas.animatePan({ ...${A}.getActiveTokens()[0].center, duration: 0 }); })()`);
    await sleep(1200);
    await cdp.eval("window.__lt.length = 0, 1");

    /* hit: a third of max (at least 2), real document update */
    const hitTo = Math.max(1, pick.health.value - Math.max(2, Math.round(pick.health.max / 3)));
    let m = await now(cdp);
    await cdp.eval(`${A}.update({ "system.derived.health.value": ${hitTo} }).then(() => 1)`);
    const hit = await afterHook(cdp, m, "moinensScreenEffects.moment", "gm-hit");
    note("hit", { to: hitTo, ev: await cdp.eval(`window.__ev.filter((e) => e.t >= ${m})`).then((e) => e.map((x) => ({ h: x.h, dt: x.t - m, d: x.d }))), shot: hit.shot, active: await cdp.eval(`game.modules.get("${MOD}").api.probe().then((p) => p.active)`) });
    await sleep(3500);

    /* crit: a "grave" (7) injury from the book's table */
    m = await now(cdp);
    const crit = await cdp.eval(`(async () => {
      const tab = await fromUuid("Compendium.invincible.rolltables.RollTable.lRIHdMV6UBdDaeae");
      const r = tab?.results?.find((r) => r.range?.[0] === 7);
      const doc = r ? await fromUuid(r.documentUuid ?? "") : null;
      if (!doc) return { error: "no table result 7", table: !!tab };
      const before = performance.now();
      await ${A}.update({ "system.derived.health.value": Math.max(1, ${A}.system.derived.health.value - 1) });
      const [it] = await ${A}.createEmbeddedDocuments("Item", [doc.toObject()]);
      return { item: it?.name, type: it?.type, took: Math.round(performance.now() - before) };
    })()`);
    const critH = await afterHook(cdp, m, "moinensScreenEffects.moment", "gm-crit", 700);
    note("crit", { ...crit, ev: (await cdp.eval(`window.__ev.filter((e) => e.t >= ${m})`)).map((x) => ({ h: x.h, dt: x.t - m, d: x.d })), shot: critH.shot });
    await sleep(5000);

    /* broken: Health 0 */
    m = await now(cdp);
    await cdp.eval(`${A}.update({ "system.derived.health.value": 0 }).then(() => 1)`);
    await afterHook(cdp, m, "moinensScreenEffects.states", "gm-broken-early", 100);
    await sleep(2500);
    note("broken", { shot: await shot(cdp, "gm-broken"), worn: await cdp.eval(`game.modules.get("${MOD}").api.probe().then((p) => p.worn)`), ev: (await cdp.eval(`window.__ev.filter((e) => e.t >= ${m})`)).map((x) => ({ h: x.h, dt: x.t - m, d: x.d })) });

    /* despair: Resolve 0 (Health back first so the cold vignette shows alone) */
    await cdp.eval(`${A}.update({ "system.derived.health.value": ${pick.health.value} }).then(() => 1)`);
    await sleep(2500);
    m = await now(cdp);
    await cdp.eval(`${A}.update({ "system.derived.resolve.value": 0 }).then(() => 1)`);
    await sleep(3500);
    note("despair", { shot: await shot(cdp, "gm-despair"), worn: await cdp.eval(`game.modules.get("${MOD}").api.probe().then((p) => p.worn)`), ev: (await cdp.eval(`window.__ev.filter((e) => e.t >= ${m})`)).map((x) => ({ h: x.h, dt: x.t - m, d: x.d })) });
    note("longTasksDuringGm", await cdp.eval("window.__lt"));

    /* put it back */
    await cdp.eval(`(async () => {
      const keep = new Set(${JSON.stringify(pick.items)});
      const extra = ${A}.items.filter((i) => !keep.has(i.id)).map((i) => i.id);
      if (extra.length) await ${A}.deleteEmbeddedDocuments("Item", extra);
      await ${A}.update({ "system.derived.health.value": ${pick.health.value}, "system.derived.resolve.value": ${pick.resolve.value} });
      await game.settings.set("${MOD}", "audience", "owners");
    })()`);
    await sleep(3000);
    note("restored", await cdp.eval(`({ health: ${A}.system.derived.health.value, resolve: ${A}.system.derived.resolve.value, items: ${A}.items.size, worn: null })`));
    note("idleAfterGm", await cdp.eval(`game.modules.get("${MOD}").api.probe().then((p) => ({ active: p.active, worn: p.worn }))`));

    /* ---------- player ---------- */
    if (pick.playerOwns) {
      await cdp.eval("game.logOut?.(), 1").catch(() => 0);
      await sleep(2000);
      await join(cdp, PLAYER);
      note("playerProbe", await cdp.eval(`game.modules.get("${MOD}").api.probe()`));
      await cdp.eval(`(() => { const t = ${A}.getActiveTokens()[0]; t?.control({ releaseOthers: true }); if (t) canvas.animatePan({ ...t.center, duration: 0 }); })()`);
      await sleep(1200);
      await cdp.eval("window.__lt.length = 0, 1");
      m = await now(cdp);
      await cdp.eval(`${A}.update({ "system.derived.health.value": ${hitTo} }).then(() => 1)`);
      const ph = await afterHook(cdp, m, "moinensScreenEffects.moment", "player-hit");
      note("playerHit", { ev: (await cdp.eval(`window.__ev.filter((e) => e.t >= ${m})`)).map((x) => ({ h: x.h, dt: x.t - m, d: x.d })), shot: ph.shot });
      await sleep(4000);
      await cdp.eval(`${A}.update({ "system.derived.health.value": ${pick.health.value} }).then(() => 1)`);
      await sleep(1500);
      note("longTasksDuringPlayer", await cdp.eval("window.__lt"));
    } else note("player", "skipped: the player owns no superhero with a token here");
  } finally {
    fs.writeFileSync(path.join(SHOTS, "live-report.json"), JSON.stringify(report, null, 2));
    await close();
  }
}
main().catch((e) => { console.error(e); fs.writeFileSync(path.join(SHOTS, "live-report.json"), JSON.stringify({ ...report, error: String(e?.stack ?? e) }, null, 2)); process.exit(1); });
