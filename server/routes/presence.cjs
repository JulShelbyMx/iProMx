const crypto = require('crypto');
const visitors = new Map();
const TTL = 75000;
const LIMIT = 5000;

module.exports = (req, res) => {
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' });
    return res.end();
  }

  const now = Date.now();
  for (const [id, seen] of visitors) {
    if (now - seen > TTL) visitors.delete(id);
  }

  const match = (req.headers.cookie || '').match(/(?:^|;\s*)ipx_vid=([a-f0-9-]{36})(?:;|$)/i);
  let id = match?.[1];
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store'
  };

  if (!id) {
    id = crypto.randomUUID();
    headers['Set-Cookie'] =
      `ipx_vid=${id}; Path=/; Max-Age=86400; HttpOnly; Secure; SameSite=Lax`;
  }

  if (!visitors.has(id) && visitors.size >= LIMIT) {
    const oldest = [...visitors].sort((a, b) => a[1] - b[1])[0];
    if (oldest) visitors.delete(oldest[0]);
  }

  visitors.set(id, now);
  res.writeHead(200, headers);
  res.end(JSON.stringify({ online: visitors.size }));
};
