#!/usr/bin/env node
/**
 * iPROMX — build du site iProMx
 *
 *  Sources (racine)  ──►  dist/
 *
 *  • Chaque .js / .css reçoit une version = hash de SON contenu (après minification).
 *    Un fichier inchangé garde la même URL -> reste en cache ; un fichier modifié
 *    change d'URL -> rechargé partout. Plus aucun numéro à maintenir à la main.
 *  • Les pages HTML référencent leurs ressources sans version ; le build ajoute
 *    ?v=<hash> (URL absolue) et injecte un manifeste inline (window.IPX).
 *  • Les chargements dynamiques passent par IPX.asset()/IPX.sequence() (ordre conservé).
 *  • "Une seule ligne" pour tout invalider : versioning.json -> "salt" (ou env IPX_SALT).
 *  • N'est publié que dist/ : sources, functions, package.json, .env... ne sont plus exposés.
 *
 *  Usage : node scripts/build.mjs [--dev] [--no-minify]
 *    --dev : pas de hash ni de minification (développement local)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT  = path.resolve(ROOT, process.env.IPX_OUT || 'dist');
const DEV  = process.argv.includes('--dev');
const MIN  = !DEV && !process.argv.includes('--no-minify');

const PUBLIC_FILES = new Set([
  'index.html', 'episode.html', 'character.html', 'cinematic.html', 'mapping.html',
  'app.js', 'data.js', 'firebase-auth.js', 'ipromx.js', 'push.js', 'sw.js',
  'styles.css', 'player.css', 'manifest.json', 'sitemap.xml', '_redirects',
  'character-history.json', 'well-known/discord',
  '404.html', 'confidentialite.html', 'mentions-legales.html', 'conditions.html', 'robots.txt',
]);

const salt = process.env.IPX_SALT || JSON.parse(fs.readFileSync(path.join(ROOT, 'versioning.json'), 'utf8')).salt || '';
const sha  = (buf, n = 10) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, n);
const fail = (m) => { console.error('✗ ' + m); process.exitCode = 1; throw new Error(m); };

// ── 1. Inventaire ────────────────────────────────────────────
const files = [...PUBLIC_FILES].filter(rel => fs.existsSync(path.join(ROOT, rel)) && fs.statSync(path.join(ROOT, rel)).isFile());
const missingPublicFiles = [...PUBLIC_FILES].filter(rel => !files.includes(rel));
if (missingPublicFiles.length) fail('Fichier(s) public(s) attendu(s) absent(s) : ' + missingPublicFiles.join(', '));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const put = (rel, data) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };

// ── 2. Ressources versionnées (js / css) ─────────────────────
const manifest = {};
const sizes = {};
for (const rel of files.filter(f => /\.(js|css)$/.test(f))) {
  let code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const before = Buffer.byteLength(code);
  if (/\.(js|css)\?v=\d/.test(code)) fail(`${rel} : référence locale versionnée à la main (?v=NN). Utiliser IPX.asset().`);
  if (MIN) {
    try {
      code = (await transform(code, { loader: rel.endsWith('.css') ? 'css' : 'js', minify: true, legalComments: 'none',
                                      target: 'es2020' })).code;
    } catch (e) { fail(`Minification de ${rel} : ${e.message.split('\n')[0]}`); }
  }
  put(rel, code);
  sizes[rel] = [before, Buffer.byteLength(code)];
  if (!DEV) manifest[rel] = sha(code + '\0' + salt);
}

// ── 3. Pages HTML ────────────────────────────────────────────
const htmlFiles = files.filter(f => f.endsWith('.html'));
const raw = Object.fromEntries(htmlFiles.map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
const runtimeRaw = fs.readFileSync(path.join(ROOT, 'scripts/ipx-runtime.js'), 'utf8');
const build = sha(JSON.stringify(manifest) + Object.values(raw).join('\0') + runtimeRaw + salt, 12);


if (runtimeRaw.split('__IPX_DATA__').length !== 2) fail('ipx-runtime.js : le jeton __IPX_DATA__ doit apparaître exactement une fois');
const runtimeSrc = runtimeRaw.replace('__IPX_DATA__', JSON.stringify({ build: DEV ? '' : build, assets: manifest }));
const runtime = MIN ? (await transform(runtimeSrc, { minify: true, loader: 'js' })).code : runtimeSrc;
const URL_RE = /(\b(?:src|href)=)(["'])([^"'#]+?\.(?:js|css))(\?[^"']*)?\2/g;

for (const f of htmlFiles) {
  let html = raw[f];
  html = html.replace(URL_RE, (m, attr, q, url) => {
    if (/^(https?:)?\/\//i.test(url) || /^(data|blob):/.test(url)) return m;       // externe
    const key = url.replace(/^\.?\//, '');
    if (!fs.existsSync(path.join(ROOT, key))) fail(`${f} : ressource locale introuvable → ${url}`);
    return `${attr}${q}/${key}${manifest[key] ? '?v=' + manifest[key] : ''}${q}`;
  });
  html = html.replace(/<!--IPX:preload ([^>]+?)-->/g, (m, list) => list.trim().split(/\s+/).map(k => {
    if (!(k in sizes)) fail(`${f} : preload inconnu ${k}`);
    return `<link rel="preload" as="${k.endsWith('.css') ? 'style' : 'script'}" href="/${k}${manifest[k] ? '?v=' + manifest[k] : ''}">`;
  }).join('\n  '));
  if (!/<head[^>]*>/i.test(html)) fail(`${f} : <head> introuvable`);
  html = html.replace(/<head[^>]*>/i, h => `${h}\n  <script>${runtime}</script>`);   // manifeste dispo avant tout autre script
  put(f, html);
}

// ── 4. Fichiers statiques (copie telle quelle) ───────────────
for (const f of files.filter(f => !/\.(js|css|html)$/.test(f))) put(f, fs.readFileSync(path.join(ROOT, f)));
put('build-info.json', JSON.stringify({ build: DEV ? 'dev' : build, assets: manifest }, null, 1));

// ── 5. Audit : aucune ressource locale non versionnée / orpheline ─
if (!DEV) {
  const problems = [];
  for (const f of htmlFiles) {
    const out = fs.readFileSync(path.join(OUT, f), 'utf8');
    for (const m of out.matchAll(URL_RE)) {
      const u = m[3];
      if (/^(https?:)?\/\//i.test(u)) continue;
      if (!/\?v=[0-9a-f]{10}$/.test(m[4] || '')) problems.push(`${f}: ${u} sans version`);
    }
  }
  for (const rel of Object.keys(manifest).filter(r => r.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(OUT, rel), 'utf8');
    for (const k of Object.keys(manifest)) {
      // Le service worker doit conserver une URL stable.
      if (rel === 'push.js' && k === 'sw.js') continue;
      const lit = new RegExp(`["'\`]/?${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^"'\`]*["'\`]`);
      const m = code.match(lit);
      if (m && !/IPX\.(asset|script|sequence)/.test(code.slice(Math.max(0, m.index - 60), m.index))) problems.push(`${rel}: littéral "${k}" hors IPX.*`);
    }
  }
  if (problems.length) fail('Audit versionnage :\n  - ' + problems.join('\n  - '));
}


// ── 3. Médias publics : vidéos et sous-titres ────────────────
const videoRoot = path.join(ROOT, 'vidéos');
let videoFiles = 0;

function copyVideoTree(src, dest) {
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);

    if (entry.isSymbolicLink()) fail('Lien symbolique interdit dans vidéos/: ' + entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      copyVideoTree(from, to);
    } else if (entry.isFile()) {
      if (!/\.(mp4|vtt)$/i.test(entry.name)) {
        fail('Extension non autorisée dans vidéos/: ' + entry.name);
      }
      fs.mkdirSync(dest, { recursive: true });
      fs.copyFileSync(from, to);
      videoFiles++;
    }
  }
}

if (!fs.existsSync(videoRoot) || !fs.statSync(videoRoot).isDirectory()) {
  fail('Dossier vidéos/ absent.');
}
copyVideoTree(videoRoot, path.join(OUT, 'vidéos'));

const kb = n => (n / 1024).toFixed(1).padStart(7) + ' Ko';
console.log(`✓ iProMx build ${DEV ? '(dev)' : build} → dist/  (${files.length} fichiers, salt="${salt}")`);
for (const [k, [a, b]] of Object.entries(sizes)) console.log(`  ${k.padEnd(18)} ${kb(a)} → ${kb(b)}  ${manifest[k] ? '?v=' + manifest[k] : ''}`);
