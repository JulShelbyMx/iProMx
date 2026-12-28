function json(res, status, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(JSON.stringify(data));
}

async function readJson(req, maxBytes = 65536) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > maxBytes) {
      const error = new Error('Payload trop volumineux.');
      error.status = 413;
      throw error;
    }
  }
  try {
    return JSON.parse(body || '{}');
  } catch {
    const error = new Error('JSON invalide.');
    error.status = 400;
    throw error;
  }
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || 'unknown')
    .split(',')[0].trim().slice(0, 100);
}

module.exports = { json, readJson, clientIp };
