const admin = require('firebase-admin');
const crypto = require('crypto');
const { consumeRateLimit } = require('./lib/rate-limit');

const MAX = 3;
const WINDOW = 60 * 60 * 1000;

function getClientIp(headers = {}) {
  return headers['x-nf-client-connection-ip']
    || headers['client-ip']
    || headers['x-forwarded-for']?.split(',')[0]?.trim()
    || 'unknown';
}

function getDb() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_ADMIN_KEY;
    if (!raw) throw new Error('FIREBASE_ADMIN_KEY absente');
    admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
  }
  return admin.firestore();
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  try {
    const ip = getClientIp(event.headers || {});
    const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 40);
    const result = await consumeRateLimit({
      db: getDb(), collection: '_rate_limits', docId: `rate_${ipHash}`,
      max: MAX, windowMs: WINDOW, metadata: { ipHash },
    });

    if (!result.allowed) {
      return {
        statusCode: 429,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: `Trop d'inscriptions depuis cette IP. Réessaie dans ${result.resetIn} min.` }),
      };
    }
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: true, remaining: result.remaining }),
    };
  } catch (error) {
    console.error('[register-rate-limit] Firestore indisponible:', error.message);
    return {
      statusCode: 503,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
      body: JSON.stringify({ ok: false, error: 'Vérification temporairement indisponible. Réessaie dans une minute.' }),
    };
  }
};
