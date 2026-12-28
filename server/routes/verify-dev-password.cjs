const crypto = require('crypto');
const { consumeRateLimit } = require('../lib/rate-limit.cjs');
const { getDb } = require('../lib/firebase-db.cjs');
const { json, readJson, clientIp } = require('../lib/http.cjs');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return json(res, 405, { ok: false }, { Allow: 'POST' });
  }

  const realPassword = process.env.DEV_MODE_PASSWORD;
  if (!realPassword) {
    console.error('[verify-dev-password] Mot de passe non configuré.');
    return json(res, 503, { ok: false });
  }

  let body;
  try {
    body = await readJson(req, 4096);
  } catch (error) {
    return json(res, error.status || 400, { ok: false });
  }

  const password = body.password;
  if (typeof password !== 'string' || !password || password.length > 256) {
    return json(res, 200, { ok: false });
  }

  try {
    const ipHash = crypto.createHash('sha256')
      .update(clientIp(req)).digest('hex').slice(0, 40);

    const limit = await consumeRateLimit({
      db: getDb(),
      collection: '_rate_limits',
      docId: `devpwd_${ipHash}`,
      max: 10,
      windowMs: 60 * 60 * 1000,
      metadata: { ipHash, purpose: 'dev-password' },
    });

    if (!limit.allowed) {
      return json(res, 429, {
        ok: false,
        error: 'Trop de tentatives. Réessaie plus tard.',
      });
    }
  } catch (error) {
    console.error('[verify-dev-password] Rate limit:', error.message);
    return json(res, 503, {
      ok: false,
      error: 'Vérification temporairement indisponible.',
    }, { 'Retry-After': '60' });
  }

  const hash = value => crypto.createHash('sha256').update(value).digest();
  const ok = crypto.timingSafeEqual(hash(password), hash(realPassword));

  return json(res, 200, { ok });
};
