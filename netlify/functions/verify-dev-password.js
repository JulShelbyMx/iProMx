// Le mot de passe réel reste côté serveur (variable Netlify DEV_MODE_PASSWORD).
const admin = require('firebase-admin');
const crypto = require('crypto');
const { consumeRateLimit } = require('./lib/rate-limit');

const MAX_ATTEMPTS = 10;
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

  const realPassword = process.env.DEV_MODE_PASSWORD;
  if (!realPassword) {
    console.error('[verify-dev-password] DEV_MODE_PASSWORD non configurée.');
    return { statusCode: 503, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: false }) };
  }

  let password;
  try { password = JSON.parse(event.body || '{}').password; }
  catch { return { statusCode: 400, body: 'Bad Request' }; }
  if (typeof password !== 'string' || !password || password.length > 256) {
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: false }) };
  }

  try {
    const ip = getClientIp(event.headers || {});
    const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 40);
    const limit = await consumeRateLimit({
      db: getDb(), collection: '_rate_limits', docId: `devpwd_${ipHash}`,
      max: MAX_ATTEMPTS, windowMs: WINDOW, metadata: { ipHash, purpose: 'dev-password' },
    });
    if (!limit.allowed) {
      return {
        statusCode: 429,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ok: false, error: 'Trop de tentatives. Réessaie plus tard.' }),
      };
    }
  } catch (error) {
    console.error('[verify-dev-password] Rate limit indisponible:', error.message);
    return {
      statusCode: 503,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
      body: JSON.stringify({ ok: false, error: 'Vérification temporairement indisponible.' }),
    };
  }

  const hash = (value) => crypto.createHash('sha256').update(String(value)).digest();
  const ok = crypto.timingSafeEqual(hash(password), hash(realPassword));
  return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok }) };
};
