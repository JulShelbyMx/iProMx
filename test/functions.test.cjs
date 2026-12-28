// Vérifie que Firebase Admin s'initialise réellement (avec une clé jetable, sans réseau).
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
process.env.FIREBASE_ADMIN_KEY = JSON.stringify({
  project_id: 'test', client_email: 'test@test.iam.gserviceaccount.com', private_key: privateKey,
});

const { getDb } = require('../server/lib/firebase-db.cjs');
const db = getDb();
assert.equal(typeof db.collection, 'function');
assert.equal(typeof db.runTransaction, 'function');
assert.equal(getDb(), db, 'instance réutilisée');
require('../server/routes/check-register-limit.cjs');
require('../server/routes/verify-dev-password.cjs');
console.log('✓ initialisation Firebase Admin OK');
