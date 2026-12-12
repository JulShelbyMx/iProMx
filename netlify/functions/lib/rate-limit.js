// Shared Firestore rate limiter for Netlify Functions.
// A missing/expired document is created with count=1; never update a missing doc.
async function consumeRateLimit({ db, collection, docId, max, windowMs, now = Date.now(), metadata = {} }) {
  if (!db) throw new Error('Firestore indisponible');
  if (!Number.isInteger(max) || max < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
    throw new TypeError('Paramètres de rate limit invalides');
  }

  const ref = db.collection(collection).doc(docId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const previous = snap.exists ? (snap.data() || {}) : null;
    const start = previous && Number(previous.windowStart);
    const count = previous && Number(previous.count);
    const validWindow = previous && Number.isFinite(start) && now >= start && (now - start) < windowMs;

    if (!validWindow) {
      tx.set(ref, { ...metadata, count: 1, windowStart: now, updatedAt: new Date(now).toISOString() });
      return { allowed: true, remaining: max - 1, resetIn: 0 };
    }

    const safeCount = Number.isSafeInteger(count) && count >= 0 ? count : 0;
    if (safeCount >= max) {
      return {
        allowed: false,
        remaining: 0,
        resetIn: Math.max(1, Math.ceil((windowMs - (now - start)) / 60000)),
      };
    }

    tx.update(ref, {
      count: safeCount + 1,
      updatedAt: new Date(now).toISOString(),
    });
    return { allowed: true, remaining: max - safeCount - 1, resetIn: 0 };
  });
}

module.exports = { consumeRateLimit };
