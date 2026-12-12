const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'ipromx.js'), 'utf8');
const match = source.match(/function searchEpisodes\(chars, q, limit\) \{[\s\S]*?\n\}/);
assert.ok(match, 'searchEpisodes doit exister');
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(`
  const _normSearch = s => String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
  ${match[0]}
  this.searchEpisodes = searchEpisodes;
`, sandbox);

const characters = [{
  familyId: 'flash', id: 'john', name: 'John Flash',
  seasons: { s1: [
    { num: 1, title: 'Le commencement' },
    { num: 3, title: 'La révélation' },
    { num: 7, title: 'Le dernier voyage' },
  ] },
}];
let results = sandbox.searchEpisodes(characters, 'ep 3', 8);
assert.equal(results.length, 1);
assert.equal(results[0].num, 3, 'la recherche par numéro d’épisode fonctionne');
results = sandbox.searchEpisodes(characters, 'revelation', 8);
assert.equal(results.length, 1);
assert.equal(results[0].title, 'La révélation', 'la recherche de titre ignore les accents');
results = sandbox.searchEpisodes(characters, 'aucun resultat', 8);
assert.equal(results.length, 0);

const start = source.indexOf('const SEARCH_HISTORY_KEY');
const end = source.indexOf('\n// ── NAV', start);
const searchBlock = source.slice(start, end);
assert.ok(start >= 0 && end > start);
assert.doesNotMatch(searchBlock, /innerHTML|outerHTML|onclick\s*=|onmouseover\s*=|onmouseout\s*=/);
assert.match(searchBlock, /textContent/);
console.log('✓ 6 tests recherche/XSS OK');
