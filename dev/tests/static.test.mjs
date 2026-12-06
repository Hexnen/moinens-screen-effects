// static checks: manifest paths exist, every MSE.* key the code and template use is in both languages, both languages have the same keys
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { t, ok, eq } from "./_t.mjs";

const MOD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => fs.readFileSync(path.join(MOD, p), "utf8");
const walk = (d) => fs.readdirSync(path.join(MOD, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));

t("module.json: id = folder, every listed file exists, v14", () => {
  const m = JSON.parse(read("module.json"));
  eq(m.id, path.basename(MOD)); eq(m.compatibility.verified, "14");
  for (const f of [...m.esmodules, ...m.styles, ...m.languages.map((l) => l.path), m.license, m.readme]) ok(fs.existsSync(path.join(MOD, f)), `missing ${f}`);
  ok(m.download.includes(`v${m.version}`), "download names the version");
});
t("every MSE key used exists in en and pl; en and pl have the same keys", () => {
  const en = JSON.parse(read("lang/en.json")), pl = JSON.parse(read("lang/pl.json"));
  eq(Object.keys(en).sort(), Object.keys(pl).sort());
  const files = [...walk("scripts").filter((f) => f.endsWith(".mjs")), ...walk("templates")];
  const used = new Set();
  for (const f of files) for (const m of read(f).matchAll(/["'`](MSE\.[A-Za-z0-9_.]+)["'`]/g)) used.add(m[1]);
  for (const k of used) ok(k in en, `missing key ${k}`);
  /* the keys built from ids at run time */
  for (const id of ["hit", "crit", "broken", "stress", "despair"]) { ok(`MSE.Effect.${id}` in en); ok(`MSE.EffectHint.${id}` in en); }
  for (const a of ["owners", "ownersGm", "all"]) ok(`MSE.Settings.Audience.${a}` in en);
  for (const p of ["invincible", "hitpoints"]) ok(`MSE.Preset.${p}` in en);
});
t("no Quickstart: rules are not read from the system's Quickstart journal", () => {
  for (const f of walk("scripts")) ok(!/quickstart/i.test(read(f).replace(/never the Quickstart/gi, "")), f);
});
