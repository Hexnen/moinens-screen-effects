// Moinen's Screen Effects: a tiny static server for the offline preview (dev only, binds 127.0.0.1).
//   /            -> dev/harness/preview.html
//   /module/...  -> this module's folder
//   /data/...    -> the Foundry Data folder (read-only, pictures only), for a map and a token picture
//   node dev/harness/serve.mjs [port=30970]       (or import { serve } and call serve(port))
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MOD = path.resolve(HERE, "../..");
const DATA = path.resolve(MOD, "../..");
const TYPES = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };
const PICS = new Set([".webp", ".png", ".jpg", ".jpeg"]);

export function serve(port = 30970) {
  const srv = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = null;
    if (url === "/" || url === "/preview.html") file = path.join(HERE, "preview.html");
    else if (url.startsWith("/module/")) file = path.resolve(MOD, "." + url.slice(7));
    else if (url.startsWith("/data/")) { file = path.resolve(DATA, "." + url.slice(5)); if (!PICS.has(path.extname(file).toLowerCase())) file = null; }
    const root = url.startsWith("/data/") ? DATA : url.startsWith("/module/") ? MOD : HERE;
    if (!file || !file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => srv.listen(port, "127.0.0.1", () => resolve(srv)));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 30970);
  serve(port).then(() => console.log(`preview: http://127.0.0.1:${port}/`));
}
