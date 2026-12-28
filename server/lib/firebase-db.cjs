const fs = require('fs');
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

function getDb() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_ADMIN_KEY
      || fs.readFileSync(process.env.FIREBASE_ADMIN_KEY_FILE || '/etc/ipromx/firebase-admin.json', 'utf8');
    const serviceAccount = JSON.parse(raw);
    initializeApp({ credential: cert(serviceAccount) });
  }
  return getFirestore();
}

module.exports = { getDb };
