// tiny POST saver for the bake page (writes only under examples/)
import http from 'node:http'; import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  if (req.method === 'POST' && u.pathname === '/save') {
    const rel = u.searchParams.get('path') || '';
    if (!/^(examples\/[a-z0-9-]+|bench\/results)\/[a-zA-Z0-9._-]+$/.test(rel)) { res.writeHead(400); res.end('bad path'); return; }
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const fp = path.join(root, rel);
      mkdirSync(path.dirname(fp), { recursive: true });
      writeFileSync(fp, Buffer.concat(chunks));
      res.writeHead(200, cors);
      res.end('saved ' + rel + ' ' + Buffer.concat(chunks).length);
    });
    return;
  }
  res.writeHead(404); res.end('no');
}).listen(8140, '127.0.0.1', () => console.log('save server :8140'));
