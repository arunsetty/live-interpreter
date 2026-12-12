// A small static server for public/ on a free port, for the browser test and the demo recorder.
// /api/* is not served here: each script answers it in the browser with the real Worker code.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

// extra: { "/path": "body" } served as HTML, for pages that are not in public/.
export function serve(extra = {}) {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (extra[path]) { res.writeHead(200, { "content-type": TYPES[".html"] }); res.end(extra[path]); return; }
    const file = join(ROOT, normalize(decodeURIComponent(path.endsWith("/") ? path + "index.html" : path)));
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    let data;
    try { data = await readFile(file); } catch { res.writeHead(404).end("Not found"); return; }
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(data);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ url: `http://localhost:${server.address().port}`, close: () => server.close() })));
}

// Google Chrome by default (macOS path); set CHROME to use another Chrome or Chromium.
export const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
