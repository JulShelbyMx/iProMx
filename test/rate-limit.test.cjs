const assert = require('node:assert/strict');
const { consumeRateLimit } = require('../netlify/functions/lib/rate-limit');

class FakeFirestore {
  constructor() { this.docs = new Map(); }
  collection(name) {
    return { doc: (id) => ({ key: `${name}/${id}` }) };
  }
  async runTransaction(callback) {
    const writes = [];
    const tx = {
      get: async (ref) => {
        const value = this.docs.get(ref.key);
        return { exists: value !== undefined, data: () => value && structuredClone(value) };
      },
      set: (ref, value) => writes.push(() => this.docs.set(ref.key, structuredClone(value))),
      update: (ref, value) => writes.push(() => {
        if (!this.docs.has(ref.key)) throw new Error('update on missing document');
        this.docs.set(ref.key, { ...this.docs.get(ref.key), ...structuredClone(value) });
      }),
    };
    const result = await callback(tx);
    for (const apply of writes) apply();
    return result;
  }
}

(async () => {
  const db = new FakeFirestore();
  const base = { db, collection: 'limits', docId: 'test-ip', max: 3, windowMs: 60_000, now: 1_000_000 };
  let result = await consumeRateLimit(base);
  assert.equal(result.allowed, true); assert.equal(result.remaining, 2);
  assert.equal(db.docs.get('limits/test-ip').count, 1, 'first request creates document with count=1');

  result = await consumeRateLimit({ ...base, now: 1_001_000 });
  assert.equal(result.allowed, true); assert.equal(result.remaining, 1);
  result = await consumeRateLimit({ ...base, now: 1_002_000 });
  assert.equal(result.allowed, true); assert.equal(result.remaining, 0);
  result = await consumeRateLimit({ ...base, now: 1_003_000 });
  assert.equal(result.allowed, false); assert.equal(result.remaining, 0);
  assert.ok(result.resetIn > 0);

  result = await consumeRateLimit({ ...base, now: 1_061_000 });
  assert.equal(result.allowed, true); assert.equal(result.remaining, 2);
  assert.equal(db.docs.get('limits/test-ip').count, 1, 'expired window resets to count=1');

  const malformed = new FakeFirestore();
  malformed.docs.set('limits/bad', { count: 'not-a-number', windowStart: 1_000_000 });
  result = await consumeRateLimit({ ...base, db: malformed, docId: 'bad', now: 1_001_000 });
  assert.equal(result.allowed, true); assert.equal(malformed.docs.get('limits/bad').count, 1);

  await assert.rejects(() => consumeRateLimit({ ...base, db: null }), /Firestore indisponible/);
  console.log('✓ 11 tests rate-limit OK');
})().catch(error => { console.error(error); process.exitCode = 1; });
