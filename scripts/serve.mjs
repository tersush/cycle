import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT ?? 4173);
const host = process.env.HOST ?? '127.0.0.1';
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const resource = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
    // Сервер разработки отдаёт только файлы приложения, без служебных папок.
    if (!(resource === 'index.html' || resource === 'styles.css' || resource === 'favicon.svg' || /^src\/[a-z-]+\.js$/u.test(resource))) {
      res.writeHead(404).end('Not found'); return;
    }
    const data = await readFile(path.join(root, resource));
    res.writeHead(200, { 'Content-Type': mime[path.extname(resource)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(404).end('Not found'); }
});
server.on('error', error => { console.error(`Не удалось запустить сервер: ${error.message}`); process.exitCode = 1; });
server.listen(port, host, () => console.log(`Цикл: http://${host}:${port}\nОстановить: Ctrl+C`));
