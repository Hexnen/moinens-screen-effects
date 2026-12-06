// Moinen's Screen Effects: node tests (no Foundry). node dev/run-tests.mjs  -> exit 1 on any failure
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { results } from "./tests/_t.mjs";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "tests");
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith(".test.mjs")).sort()) {
  const before = results.length;
  await import(pathToFileURL(path.join(DIR, f)).href);
  for (const r of results.slice(before)) r.file = f;
}
let bad = 0;
for (const r of results) { if (!r.ok) bad++; console.log(`${r.ok ? "ok  " : "FAIL"} ${r.file}: ${r.name}${r.ok ? "" : `\n     ${r.err}`}`); }
console.log(`\n${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
