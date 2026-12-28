const crypto = require('crypto');
const { consumeRateLimit } = require('../lib/rate-limit.cjs');
const { getDb } = require('../lib/firebase-db.cjs');
const { json, readJson, clientIp } = require('../lib/http.cjs');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return json(res, 405, { error: 'Method Not Allowed' }, { Allow: 'POST' });
  }

  try {
    await readJson(req, 4096);
    const ipHash = crypto.createHash('sha256')
      .update(clientIp(req)).digest('hex').slice(0, 40);

    const result = await consumeRateLimit({
      db: getDb(),
      collection: '_rate_limits',
      docId: `rate_${ipHash}`,
      max: 3,
      windowMs: 60 * 60 * 1000,
      metadata: { ipHash },
    });

    if (!result.allowed) {
      return json(res, 429, {
        error: `Trop d'inscriptions depuis cette IP. Réessaie dans ${result.resetIn} min.`,
      });
    }

    return json(res, 200, { ok: true, remaining: result.remaining });
  } catch (error) {
    console.error('[register-rate-limit]', error.message);
    if (error.status === 400 || error.status === 413) {
      return json(res, error.status, { ok: false, error: error.message });
    }
    return json(res, 503, {
      ok: false,
      error: 'Vérification temporairement indisponible. Réessaie dans une minute.',
    }, { 'Retry-After': '60' });
  }
};
