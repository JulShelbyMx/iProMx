const { json, readJson } = require('../lib/http.cjs');

const API_URL = (process.env.IPX_PUSH_API_URL || '').replace(/\/+$/, '');
const API_KEY = process.env.IPX_PUSH_API_KEY || '';

module.exports = async (req, res, url) => {
  try {
    if (!API_URL) {
      return json(res, 500, { ok: false, error: 'Configuration manquante.' });
    }

    const origin = req.headers.origin;
    const requestOrigin = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}`;

    if ((req.method === 'POST' && origin !== 'https://ipromx.fr') ||
        (origin && origin !== 'https://ipromx.fr')) {
      return json(res, 403, { ok: false, error: 'Origin refusée.' });
    }

    const route = url.searchParams.get('route');
    const methods = { vapid: 'GET', subscribe: 'POST', unsubscribe: 'POST' };

    if (!methods[route] || req.method !== methods[route]) {
      return json(res, 400, { ok: false, error: 'Requête invalide.' });
    }

    const headers = {};
    if (origin) headers.Origin = origin;
    if (API_KEY) headers.Authorization = `Bearer ${API_KEY}`;

    const options = { method: methods[route], headers };

    if (req.method === 'POST') {
      let data;
      try {
        data = await readJson(req, 65536);
      } catch {
        return json(res, 400, { ok: false, error: 'JSON invalide.' });
      }

      if (route === 'subscribe') {
        if (!data?.subscription?.endpoint || !data?.subscription?.keys) {
          return json(res, 400, { ok: false, error: 'Abonnement invalide.' });
        }
        data.topics = ['ipromx'];
      }

      if (route === 'unsubscribe' && typeof data?.endpoint !== 'string') {
        return json(res, 400, { ok: false, error: 'Endpoint invalide.' });
      }

      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(data);
    }

    const upstream = await fetch(`${API_URL}/${route}`, { ...options, signal: AbortSignal.timeout(10000) });
    const body = await upstream.text();

    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') || 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  } catch (error) {
    console.error('[push-proxy]', error.message);
    return json(res, 502, {
      ok: false,
      error: 'Serveur de notifications indisponible.',
    });
  }
};
