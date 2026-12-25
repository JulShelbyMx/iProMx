#!/usr/bin/env node
// Serveur local minimal qui imite netlify.toml (redirections 200 + en-têtes de cache) pour tester dist/.
// Usage : node scripts/serve.mjs [port]   (par défaut 8888)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', process.env.IPX_OUT || 'dist');
const PORT = +process.argv[2] || +process.env.PORT || 8888;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
                '.json': 'application/json', '.xml': 'application/xml', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };

function rewrite(p) {                                   // même ordre que netlify.toml
  if (/^\/cinematics\/ep/.test(p)) return '/cinematic.html';
  if (/^\/mappings\/ep/.test(p))   return '/mapping.html';
  if (/^\/cinematics\/?$|^\/mappings\/?$/.test(p)) return '/index.html';
  const seg = p.split('/').filter(Boolean);
  if (seg.length === 4) return '/episode.html';
  if (seg.length === 2) return '/character.html';
  return '/404.html';
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p;
  try { p = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400); return res.end('Bad Request'); }
  if (p.startsWith('/.netlify/functions/')) { res.writeHead(404); return res.end('functions: utiliser `netlify dev`'); }
  if (p === '/') p = '/index.html';
  let file = path.join(DIST, p);
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // Les ressources avec extension ne doivent jamais retomber sur index.html.
    if (path.extname(p)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not Found'); }
    p = rewrite(p); file = path.join(DIST, p);
  }
  const ext = path.extname(file);
  const immutable = /\.(js|css)$/.test(ext) && url.searchParams.has('v');
  res.writeHead(p === '/404.html' ? 404 : 200, {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`iProMx → http://localhost:${PORT}  (dist/)`));
