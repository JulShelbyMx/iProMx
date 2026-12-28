#!/usr/bin/env node
// Vérifications statiques du build et des fonctions (npm test).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
let errors = 0, checks = 0;
const ok = (condition, message) => {
  checks++;
  if (!condition) { errors++; console.error('✗ ' + message); }
};
function walk(dir, relative = '') {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...walk(path.join(dir, entry.name), rel));
    else found.push(rel);
  }
  return found;
}

const publicFiles = [
  'index.html', 'episode.html', 'character.html', 'cinematic.html', 'mapping.html',
  'app.js', 'data.js', 'firebase-auth.js', 'ipromx.js', 'push.js', 'sw.js', 'styles.css', 'player.css',
  'manifest.json', 'sitemap.xml', '_redirects', 'character-history.json', 'well-known/discord',
  '404.html', 'confidentialite.html', 'mentions-legales.html', 'conditions.html', 'robots.txt',
  'vidéos/3frèresintro.mp4', 'vidéos/3frèresintro.vtt', 'vidéos/adriananimation1.mp4', 'vidéos/phénixanimation1.mp4',
];
const infoPath = path.join(DIST, 'build-info.json');
ok(fs.existsSync(infoPath), 'build-info.json absent');
if (!fs.existsSync(infoPath)) process.exit(1);
const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
const distFiles = walk(DIST).sort();
for (const file of publicFiles) ok(distFiles.includes(file), `dist/${file} absent`);
ok(distFiles.length === publicFiles.length + 1 && distFiles.includes('build-info.json'), 'dist contient un fichier inattendu ou manque un fichier public');

const pages = publicFiles.filter(file => file.endsWith('.html'));
for (const file of pages) {
  const html = fs.readFileSync(path.join(DIST, file), 'utf8');
  const firstScript = html.search(/<script\b/);
  ok(firstScript >= 0 && /^<script>[^]*?\.IPX\s*=/.test(html.slice(firstScript)), `${file}: le runtime IPX doit être le premier script`);
  for (const match of html.matchAll(/(?:src|href)="(\/[^"?#]+\.(?:js|css))(?:\?v=([0-9a-f]{10}))?"/g)) {
    const key = match[1].slice(1);
    ok(fs.existsSync(path.join(DIST, key)), `${file}: ${match[1]} introuvable`);
    ok(match[2] === info.assets[key], `${file}: ${match[1]} version ${match[2]} ≠ manifeste ${info.assets[key]}`);
  }
  ok(!/(?:src|href)=\"[^\"]+\.(?:js|css)\?v=\d+\b/.test(html), `${file}: ?v=NN manuel résiduel`);
}

// IPX.asset : résolution depuis les URLs profondes.
const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const runtimeMatch = indexHtml.match(/<script>([^]*?\.IPX\s*=[^]*?)<\/script>/);
ok(Boolean(runtimeMatch), 'runtime IPX introuvable dans index.html');
if (runtimeMatch) {
  const sandbox = { window: {}, document: {}, location: { hostname: 'ipromx.fr', protocol: 'https:' }, setTimeout() {}, setInterval() {}, fetch() {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(runtimeMatch[1], sandbox);
  const hash = info.assets['app.js'];
  for (const value of ['app.js', '/app.js', './app.js', 'app.js?v=91', '/app.js?v=12#x']) {
    ok(sandbox.IPX.asset(value) === `/app.js?v=${hash}`, `IPX.asset(${value}) incorrect`);
  }
  ok(sandbox.IPX.asset('https://www.youtube.com/iframe_api') === 'https://www.youtube.com/iframe_api', 'IPX.asset ressource externe');
}

// L'ordre historique des scripts de la page d'accueil est conservé.
const sourceIndex = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sequence = [...sourceIndex.matchAll(/IPX\.sequence\(\[([^\]]+)\]/g)][0];
ok(Boolean(sequence), 'IPX.sequence introuvable dans index.html');
if (sequence) {
  const order = sequence[1].match(/'([^']+)'/g).map(value => value.slice(1, -1));
  ok(JSON.stringify(order) === JSON.stringify(['/firebase-auth.js', '/data.js', '/app.js', 'https://www.youtube.com/iframe_api', '/push.js', '/ipromx.js']), 'ordre de chargement index.html modifié : ' + order.join(' → '));
}

// Syntaxe de toutes les fonctions, y compris les modules partagés imbriqués.
const sourceFiles = [
  ...fs.readdirSync(ROOT).filter(file => file.endsWith('.js')).map(file => path.join(ROOT, file)),
  ...walk(path.join(ROOT, 'server/routes')).filter(file => /\.c?js$/.test(file)).map(file => path.join(ROOT, 'server/routes', file)),
];
for (const file of sourceFiles) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  ok(result.status === 0, `${path.relative(ROOT, file)} syntaxe — ${(result.stderr || result.stdout || '').split('\n')[0]}`);
}

// Recherche : aucune insertion HTML ni gestionnaire inline pour les chaînes saisies.
const source = fs.readFileSync(path.join(ROOT, 'ipromx.js'), 'utf8');
const searchStart = source.indexOf('const SEARCH_HISTORY_KEY');
const searchEnd = source.indexOf('\n// ── NAV', searchStart);
const searchCode = source.slice(searchStart, searchEnd);
ok(searchStart >= 0 && searchEnd > searchStart, 'bloc de recherche repérable');
ok(!/innerHTML|outerHTML|onclick\s*=|onmouseover\s*=|onmouseout\s*=/.test(searchCode), 'recherche : insertion HTML/handlers inline détectés');
ok(/textContent/.test(searchCode) && /addEventListener/.test(searchCode), 'recherche : rendu DOM sûr absent');

// Le runtime fait partie de l'identifiant de build.
const buildSource = fs.readFileSync(path.join(ROOT, 'scripts/build.mjs'), 'utf8');
ok(/Object\.values\(raw\)[^;]*runtimeRaw/.test(buildSource), 'runtime non inclus dans le build ID');

// Aucun fichier serveur/configuration ne doit être publié.
for (const hidden of ['server', 'backup', 'package.json', 'package-lock.json', 'scripts', 'versioning.json', '.env', 'test']) {
  ok(!distFiles.some(file => file === hidden || file.startsWith(`${hidden}/`)), `fichier/dossier privé publié : ${hidden}`);
}
for (const file of distFiles.filter(file => /\.(js|html|json)$/.test(file))) {
  const content = fs.readFileSync(path.join(DIST, file), 'utf8');
  ok(!/gsk_[A-Za-z0-9]{20}|sk-or-v1-|"private_key"|BEGIN PRIVATE KEY/.test(content), `${file}: secret probable`);
}

console.log(errors ? `✗ ${errors} échec(s) / ${checks} contrôles` : `✓ ${checks} contrôles statiques OK`);
process.exit(errors ? 1 : 0);
