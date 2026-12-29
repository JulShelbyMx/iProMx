require('dotenv').config({ path: '/etc/ipromx/ipromx.env' });

const http = require('http');
const fs = require('fs');
const path = require('path');

const DIST = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT || 8890);
const HOST = '127.0.0.1';

const routes = new Map([
  ['/api/firebase-config', require('./routes/firebase-config.cjs')],
  ['/api/check-register-limit', require('./routes/check-register-limit.cjs')],
  ['/api/verify-dev-password', require('./routes/verify-dev-password.cjs')],
  ['/api/live-on-twitch', require('./routes/live-on-twitch.cjs')],
  ['/api/push-proxy', require('./routes/push-proxy.cjs')],
  ['/api/ia', require('./routes/ia.cjs')],
  ['/api/presence', require('./routes/presence.cjs')],
  ['/api/account-count', require('./routes/account-count.cjs')],
]);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

function rewrite(urlPath) {
  const legal = {
    '/conditions': '/conditions.html',
    '/confidentialite': '/confidentialite.html',
    '/mentions-legales': '/mentions-legales.html',
  };
  if (legal[urlPath]) return legal[urlPath];

  if (/^\/cinematics\/ep[^/]*$/.test(urlPath)) return '/cinematic.html';
  if (/^\/mappings\/ep[^/]*$/.test(urlPath)) return '/mapping.html';
  if (/^\/cinematics\/?$|^\/mappings\/?$/.test(urlPath)) return '/index.html';

  const segments = urlPath.split('/').filter(Boolean);
  if (segments.some(s => !/^[\p{L}\p{N}_-]+$/u.test(s))) return '/404.html';
  if (segments.length === 4) return '/episode.html';
  if (segments.length === 2) return '/character.html';
  return '/404.html';
}

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(), payment=()',
    'Content-Security-Policy': "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'",
    'Strict-Transport-Security': 'max-age=31536000',
  };
}

async function handleRequest(req, res) {
  let url;

  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400);
    return res.end('Bad Request');
  }

  if (url.pathname.startsWith('/api/')) {
    const handler = routes.get(url.pathname);

    if (!handler) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Route introuvable.' }));
    }

    try {
      await handler(req, res, url);
    } catch (error) {
      console.error('[iProMx API]', error);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Erreur interne du serveur.' }));
      } else if (!res.writableEnded) {
        res.end();
      }
    }
    return;
  }

  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad Request');
  }

  if (pathname.includes('\0') || pathname.split('/').some(s => s.startsWith('.'))) {
    res.writeHead(404);
    return res.end('Not Found');
  }

  if (pathname === '/') pathname = '/index.html';

  let file = path.resolve(DIST, '.' + pathname);

  if (!file.startsWith(DIST + path.sep) && file !== DIST) {
    res.writeHead(403);
    return res.end();
  }

  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    if (path.extname(pathname)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    pathname = rewrite(pathname);
    file = path.resolve(DIST, '.' + pathname);
  }

  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404);
    return res.end('Not Found');
  }

  // Empêche les liens symboliques de sortir du dossier public.
  const realDist = fs.realpathSync(DIST);
  const realFile = fs.realpathSync(file);
  if (realFile !== realDist && !realFile.startsWith(realDist + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  file = realFile;

  const ext = path.extname(file).toLowerCase();
  const immutable = /\.(js|css)$/.test(ext) && url.searchParams.has('v');

  let cache = immutable
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';

  if (pathname === '/build-info.json') cache = 'no-cache, must-revalidate';
  if (/^\/(images|fonts)\//.test(pathname)) cache = 'public, max-age=86400';
  if (['/manifest.json', '/robots.txt'].includes(pathname)) cache = 'public, max-age=86400';
  if (pathname === '/sitemap.xml') cache = 'public, max-age=3600';

  const headers = {
    ...securityHeaders(),
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Cache-Control': cache,
  };

  if (ext === '.html' || pathname === '/') {
    headers['X-Robots-Tag'] = 'index, follow';
  }

  const stat = fs.statSync(file);
  let start = 0;
  let end = stat.size - 1;
  let status = pathname === '/404.html' ? 404 : 200;

  if (['.mp4', '.webm'].includes(ext)) {
    headers['Accept-Ranges'] = 'bytes';
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      if (!match[1]) {
        const suffix = Number(match[2]);
        start = Math.max(0, stat.size - suffix);
      } else {
        start = Number(match[1]);
        end = match[2] ? Number(match[2]) : end;
      }
      if (start > end || start >= stat.size || end >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    }
  }

  headers['Content-Length'] = Math.max(0, end - start + 1);
  res.writeHead(status, headers);

  if (req.method === 'HEAD') return res.end();

  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', error => {
    console.error('[iProMx static]', error);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

const server = http.createServer(handleRequest);

server.headersTimeout = 15000;
server.requestTimeout = 120000;
server.keepAliveTimeout = 5000;

server.listen(PORT, HOST, () => {
  console.log(`[iProMx] Serveur prêt sur http://${HOST}:${PORT}`);
});

server.on('error', error => {
  console.error('[iProMx] Erreur serveur:', error);
  process.exitCode = 1;
});
