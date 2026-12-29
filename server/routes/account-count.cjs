const { getDb } = require('../lib/firebase-db.cjs');
const { json } = require('../lib/http.cjs');

let cachedCount = null;
let cachedAt = 0;
let pending = null;
const CACHE_TTL = 5 * 60 * 1000;

module.exports = async (req, res) => {
  if (req.method !== 'GET')
    return json(res, 405, { error: 'Method Not Allowed' }, { Allow: 'GET' });

  try {
    if (cachedCount === null || Date.now() - cachedAt >= CACHE_TTL) {
      if (!pending) {
        pending = (async () => {
          try {
            const snap = await getDb().collection('users').count().get();
            cachedCount = snap.data().count;
            cachedAt = Date.now();
          } finally {
            pending = null;
          }
        })();
      }
      await pending;
    }

    return json(res, 200, { count: cachedCount });
  } catch (error) {
    console.error('[account-count]', error.message);
    return json(res, 503, { error: 'Compteur temporairement indisponible.' });
  }
};
