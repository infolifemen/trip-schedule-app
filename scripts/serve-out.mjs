// Статический сервер для smoke-тестов: раздаёт out/ с учётом basePath /trip-schedule-app.
// Запуск: node scripts/serve-out.mjs [port]  (по умолчанию 4173)
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const BASE = "/trip-schedule-app";
const PORT = Number(process.argv[2] || 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const server = http.createServer(async (req, res) => {
  try {
    let urlPath = decodeURIComponent(new URL(req.url, `http://localhost:${PORT}`).pathname);
    if (urlPath === "/" || urlPath === BASE) urlPath = BASE + "/";
    if (urlPath.startsWith(BASE + "/")) urlPath = urlPath.slice(BASE.length);
    if (urlPath.endsWith("/")) urlPath += "index.html";
    const filePath = path.normalize(path.join(ROOT, urlPath));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end("Forbidden"); return; }
    let body;
    try {
      body = await readFile(filePath);
    } catch {
      // SPA-fallback: несуществующий путь без расширения → index.html
      if (!path.extname(filePath)) {
        body = await readFile(path.join(ROOT, "index.html"));
        res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store" });
        res.end(body);
        return;
      }
      res.writeHead(404); res.end("Not found"); return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  } catch (e) {
    res.writeHead(500); res.end(String(e));
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[serve-out] http://127.0.0.1:${PORT}${BASE}/ -> ${ROOT}`);
});
