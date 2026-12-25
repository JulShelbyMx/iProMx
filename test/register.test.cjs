// Inscription avec l'écouteur de session actif : createdAt ne doit être écrit qu'une fois.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const tick = () => new Promise(r => setTimeout(r, 5));

async function scenario(otherTab) {
  let doc = null, listener = null;
  const ref = {
    get: async () => { await tick(); return { exists: !!doc, data: () => doc }; },
    set: async (value, opts) => {
      await tick();
      // Même contrainte que les règles Firestore : email et createdAt immuables.
      const changed = k => k in value && value[k] !== doc[k];
      if (doc && (changed('email') || changed('createdAt'))) {
        throw Object.assign(new Error('denied'), { code: 'permission-denied' });
      }
      doc = opts?.merge ? { ...doc, ...value } : { ...value };
    },
  };
  const user = {
    uid: 'u1', email: 'a@b.fr', metadata: {}, getIdToken: async () => {},
    updateProfile: async p => { await tick(); await tick(); await tick(); await tick(); Object.assign(user, p); },
  };
  const auth = {
    setPersistence() {},
    onAuthStateChanged: cb => { listener = cb; setTimeout(() => cb(null)); },
    createUserWithEmailAndPassword: async () => {
      listener(user);
      if (otherTab) doc = { username: 'a', avatarId: 'av1', email: 'a@b.fr', history: [], myList: [], createdAt: 'autre' };
      return { user };
    },
  };
  const store = new Map();
  const firebase = { initializeApp: () => ({}), auth: () => auth, firestore: () => ({ collection: () => ({ doc: () => ref }) }) };
  firebase.auth.Auth = { Persistence: { LOCAL: 'local' } };
  const ctx = {
    console, setTimeout, clearTimeout, firebase,
    location: { hostname: 'ipromx.netlify.app', protocol: 'https:' },
    window: { __FIREBASE_CONFIG__: { apiKey: 'x' } },
    fetch: async () => ({ ok: true, status: 200 }),
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
  };
  vm.createContext(ctx);
  const src = fs.readFileSync(path.join(__dirname, '..', 'firebase-auth.js'), 'utf8');
  vm.runInContext(src + '\nthis.AUTH = AUTH;', ctx);

  await ctx.AUTH.restoreSession();
  const res = await ctx.AUTH.register('test inscription', 'a@b.fr', 'secret123');
  assert.equal(res.ok, true, res.error);
  assert.equal(doc.username, 'test inscription');
}

(async () => {
  await scenario(false);
  await scenario(true);
  console.log('✓ inscription sans conflit d\'écriture OK');
})().catch(e => { console.error(e); process.exitCode = 1; });
