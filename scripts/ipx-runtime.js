/* iPROMX — runtime de chargement (injecté inline dans <head> par scripts/build.mjs)
 * ----------------------------------------------------------------------------
 * Source de vérité unique des versions : le manifeste généré au build.
 * Les pages et les scripts ne contiennent AUCUN numéro de version : ils
 * demandent leurs ressources via IPX.asset('/fichier.js').
 * Le jeton de données ci-dessous est remplacé au build par { build, assets:{...} }.
 */
(function (w, d) {
  'use strict';
  var DATA   = __IPX_DATA__;
  var ASSETS = DATA.assets || {};
  var isLocal = ['localhost', '127.0.0.1', ''].indexOf(location.hostname) !== -1 || location.protocol === 'file:';

  function norm(p) { return String(p).replace(/[?#].*$/, '').replace(/^\.?\//, ''); }

  // '/app.js' | 'app.js' | 'app.js?v=12' -> '/app.js?v=<hash>'  (URL absolue, valable depuis /flash/david/s1/e2)
  function asset(p) {
    if (/^(https?:)?\/\//i.test(p)) return p;            // ressource externe : inchangée
    var k = norm(p), h = ASSETS[k];
    return '/' + k + (h ? '?v=' + h : '');
  }

  // Charge un script sans bloquer toute l'initialisation si une ressource externe échoue.
  function script(src) {
    return new Promise(function (res) {
      var s = d.createElement('script');
      s.src = asset(src);
      s.async = false;
      s.onload = function () { res(); };
      s.onerror = function () { console.error('[IPX] Échec du chargement du script :', s.src); res(); };
      (d.body || d.head).appendChild(s);
    });
  }

  // Chargement séquentiel : l'ORDRE du tableau est l'ordre d'exécution.
  function sequence(list) {
    return list.reduce(function (p, src) { return p.then(function () { return script(src); }); }, Promise.resolve());
  }

  // Config Firebase (Netlify Function) : chargée comme <script> (plus d'eval / new Function,
  // donc compatible avec une CSP sans 'unsafe-eval'). Contrat de la Function inchangé.
  var _cfg;
  function firebaseConfig() {
    if (isLocal || w.__FIREBASE_CONFIG__) return Promise.resolve();
    return _cfg || (_cfg = new Promise(function (res) {
      var s = d.createElement('script');
      s.src = '/.netlify/functions/firebase-config';
      s.onload = function () { res(); };
      s.onerror = function () { console.error('[IPX] Configuration Firebase indisponible'); res(); };
      d.head.appendChild(s);
    }));
  }

  // Détection de nouvelle version déployée pour les onglets restés ouverts.
  function watchUpdates() {
    if (isLocal || !DATA.build || w.__ipxWatch) return;
    w.__ipxWatch = true;
    var last = 0;
    function check() {
      var now = Date.now();
      if (now - last < 5 * 60 * 1000) return;
      last = now;
      fetch('/build-info.json?t=' + now, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.build && j.build !== DATA.build) banner(); })
        .catch(function () {});
    }
    d.addEventListener('visibilitychange', function () { if (d.visibilityState === 'visible') check(); });
    setTimeout(function runInitialCheck() {
      check();
      w.setInterval(check, 5 * 60 * 1000);
    }, 60 * 1000);
  }
  function banner() {
    if (d.getElementById('ipxUpdate')) return;
    var b = d.createElement('div');
    b.id = 'ipxUpdate'; b.className = 'ipx-update'; b.setAttribute('role', 'status');
    b.innerHTML = '<span>Une nouvelle version d\'iProMx est disponible.</span>' +
                  '<button type="button">Actualiser</button>' +
                  '<button type="button" class="ipx-update-x" aria-label="Fermer">&times;</button>';
    var btns = b.querySelectorAll('button');
    btns[0].onclick = function () { location.reload(); };
    btns[1].onclick = function () { b.remove(); };
    d.body.appendChild(b);
  }

  w.IPX = { build: DATA.build, isLocal: isLocal, asset: asset, script: script,
            sequence: sequence, firebaseConfig: firebaseConfig, watchUpdates: watchUpdates };
})(window, document);
