// Initialisation Firestore partagée par les Netlify Functions.
// firebase-admin >= 14 n'expose plus admin.apps / admin.credential / admin.firestore() :
// il faut passer par les sous-modules 'firebase-admin/app' et 'firebase-admin/firestore'.
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

function getDb() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_ADMIN_KEY;
    if (!raw) throw new Error('FIREBASE_ADMIN_KEY absente');
    initializeApp({ credential: cert(JSON.parse(raw)) });
  }
  return getFirestore();
}

module.exports = { getDb };
