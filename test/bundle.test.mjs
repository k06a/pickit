// The built page gives back what went into it: every word of every language, the rarity of every word and every UI
// text is unpacked from index.html the way the game does it (tools/bundle.mjs) and compared with dicts/ and src/i18n/.
// node --test builds the page into a temporary file first; BUNDLE=<file> checks a page that is already built
// (the release does it with the index.html it is about to publish).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBundle, unpackWords, unpackTexts, unpackRarity } from '../tools/bundle.mjs';
import { cellIds, readCell, LANGS, NONE, cellRarity, rarityCuts, rarityLevel } from '../tools/dict-store.mjs';
import { checkEntry } from '../tools/lint-dict.mjs';
import { pageNotes } from '../tools/notes.mjs';
import { base64ToBytes, cmSplit, cmJoin, cmWasmUse } from '../src/pack.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let html, sw; // the page, and the worker the build puts next to it (sw.js)
if (process.env.BUNDLE) { html = readFileSync(resolve(process.env.BUNDLE), 'utf8'); sw = readFileSync(join(dirname(resolve(process.env.BUNDLE)), 'sw.js'), 'utf8'); }
else {
  const dir = mkdtempSync(join(tmpdir(), 'pickit-bundle-'));
  try {
    execFileSync(process.execPath, [join(root, 'tools', 'build.mjs'), '--out=' + join(dir, 'index.html')], { stdio: ['ignore', 'ignore', 'inherit'] });
    html = readFileSync(join(dir, 'index.html'), 'utf8');
    sw = readFileSync(join(dir, 'sw.js'), 'utf8');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const bundle = readBundle(html);
const { index, themes } = bundle;
let unpacked; // { language: [the words of a theme] }, unpacked once
const allWords = () => unpacked || (unpacked = unpackWords(bundle));

// What a cell has to hold, from its file: the concepts that have no Russian word and those whose Russian word passes
// the checker (the build drops the rest), each as its words in the languages of the page; "" where a language has none
const wordOf = (r, l) => (l === 'ru' ? r.ru : l === 'en' ? r.en : r.t[l] && r.t[l] !== NONE ? r.t[l] : '');
const source = new Map(cellIds().map(id => [id, readCell(id).filter(r => !r.ru || !checkEntry(r.ru, r.en, +id.split('.')[1]).length)]));
// …and the rarity band of each of them, from the last column of the files: the concepts of the page cut into
// index.rare bands of about the same size (a row that has no number yet counts as the middle of its cell)
const rarity = new Map([...source].map(([id, rows]) => [id, cellRarity(rows)]));
const cuts = rarityCuts([...rarity.values()].flat(), index.rare || 1);
const bandOf = (id, i) => rarityLevel(cuts, rarity.get(id)[i]);

// The worker takes a page only when it finds the mark of its own version in it and the page is whole (src/sw.js):
// a page and a worker that disagree would leave everybody with the version they have, for good
test('the built page and its worker name the same version, the one in VERSION', () => {
  const version = (/<meta name="version" content="([^"]+)">/.exec(html.slice(0, 2000)) || [])[1];
  assert.match(String(version), /^\d+\.\d+\.\d+$/);
  assert.equal(version, readFileSync(join(root, 'VERSION'), 'utf8').trim());
  assert.equal(html.split('<meta name="version"').length, 2, 'one mark');
  assert.ok(sw.includes(`"${version}"`) || sw.includes(`'${version}'`), 'sw.js carries the version');
  assert.ok(!sw.includes('/*VERSION*/'));
  assert.match(html, /<\/html>\s*$/, 'the worker takes the end of the page for the sign that all of it has arrived');
  assert.ok(html.includes(`"${version}"`) && html.indexOf(`"${version}"`, 2000) > 0, 'the rules screen shows the same version');
});

// What is new, as the page carries it and as the worker of this version hands it to an older page (src/sw.js looks
// for exactly this tag): the newest entries of src/notes.json, in every language of the interface
test('the built page carries what is new, word for word', () => {
  const m = /<script type="application\/json" id="notes">([^<]*)<\/script>/.exec(html);
  assert.ok(m, 'the block the worker looks for');
  assert.equal(html.split('id="notes"').length, 2, 'one block');
  const notes = JSON.parse(m[1]), version = readFileSync(join(root, 'VERSION'), 'utf8').trim();
  assert.deepEqual(notes, pageNotes(version, false));
  assert.ok(notes.length > 0 && notes.every(e => /^\d+\.\d+\.\d+$/.test(e.v)), 'every entry has a number: ' + notes.map(e => e.v).join());
  const langs = readdirSync(join(root, 'src/i18n')).map(f => f.replace('.json', ''));
  for (const e of notes) assert.deepEqual(Object.keys(e.text).sort(), langs.sort(), `${e.v} in every language`);
});

test('the built page: every theme has its block, in the order of the index, and the page is whole', () => {
  assert.deepEqual([...bundle.blocks.keys()], ['ui', ...themes.map(th => 't-' + th.id)]);
  assert.ok(bundle.whole, 'the end mark comes after the last block');
  for (const b of bundle.blocks.values()) assert.match(b, /^[A-Za-z0-9+/]+=*$/);
  // a block: a column per language and the rarity after them
  for (const th of themes) assert.equal(cmSplit(base64ToBytes(bundle.blocks.get('t-' + th.id)), index.cols.length + 1).length, index.cols.length + 1, th.id);
});

test('the built page: no cell and no language of the dictionaries is left out', () => {
  assert.deepEqual(index.cells.map(c => c[0]), [...source].filter(([, rows]) => rows.length).map(([id]) => id));
  assert.deepEqual(index.cols.slice().sort(), index.langs.slice().sort());
  assert.ok(index.cols.includes('ru') && index.cols.includes('en'));
  for (const l of index.cols) assert.ok(l === 'ru' || l === 'en' || LANGS.includes(l), l);
  for (const [l, par] of Object.entries(index.lean || {})) for (const p of par) assert.ok(index.cols.includes(p), `${l} leans on ${p}`);
});

test('the built page: every word of every language is unpacked exactly as it is in dicts/', () => {
  const words = allWords();
  const counts = Object.fromEntries(index.cols.map(l => [l, 0]));
  let total = 0;
  themes.forEach((th, ti) => {
    let at = 0;
    for (const [id, n] of th.cells) {
      // the rows of a cell as the page has them and as the file has them: the same rows, whatever the order
      const got = Array.from({ length: n }, (_, i) => JSON.stringify(index.cols.map(l => words[l][ti][at + i]))).sort();
      const want = source.get(id).map(r => JSON.stringify(index.cols.map(l => wordOf(r, l)))).sort();
      assert.deepEqual(got, want, `the cell ${id}`);
      at += n; total += n;
    }
    assert.equal(at, th.n);
    for (const l of index.cols) { assert.equal(words[l][ti].length, th.n, `${l} in ${th.id}`); counts[l] += words[l][ti].filter(Boolean).length; }
  });
  assert.deepEqual(counts, index.counts);
  assert.ok(total > 10000 && index.cols.length >= 20, `${total} words in ${index.cols.length} languages`);
});

test('the built page: the rarity of every word is unpacked as the band its number in dicts/ falls into', () => {
  assert.ok(index.rare >= 2 && index.rare <= 26, 'the page says how many bands of rarity it has');
  const bands = unpackRarity(bundle), words = unpackWords(bundle, ['ru', 'en']);
  const sizes = new Array(index.rare).fill(0);
  let total = 0;
  themes.forEach((th, ti) => {
    assert.equal(bands[ti].length, th.n, th.id);
    let at = 0;
    for (const [id, n] of th.cells) {
      // a word of the page with its band against a row of the file with its band: the same pairs, whatever the order
      const key = (en, ru, band) => JSON.stringify([en, ru, band]);
      const got = Array.from({ length: n }, (_, i) => key(words.en[ti][at + i], words.ru[ti][at + i], bands[ti][at + i])).sort();
      const want = source.get(id).map((r, i) => key(r.en, r.ru, bandOf(id, i))).sort();
      assert.deepEqual(got, want, `the cell ${id}`);
      for (let i = 0; i < n; i++) sizes[bands[ti][at + i]]++;
      at += n; total += n;
    }
  });
  // every band holds words, and none is far from an even share: the slider moves by about the same number of words
  for (const [k, n] of sizes.entries()) assert.ok(n > total / index.rare / 2 && n < total / index.rare * 2, `band ${k}: ${n} of ${total} words`);
  // the bands follow the numbers: what is rarer in the files is never in a more common band
  const flat = [...source].flatMap(([id, rows]) => rows.map((r, i) => [rarity.get(id)[i], bandOf(id, i)])).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < flat.length; i++) assert.ok(flat[i][1] >= flat[i - 1][1]);
  // the numbers themselves are sane: the commonest words are common, the learned ones are rare
  const numberOf = ru => { for (const [id, rows] of source) { const i = rows.findIndex(r => r.ru === ru); if (i >= 0) return rarity.get(id)[i]; } return assert.fail(`no word ${ru}`); };
  for (const [common, rare] of [['мама', 'катакомбы'], ['вода', 'дуршлаг'], ['дом', 'эпистемология'], ['время', 'кошка']]) assert.ok(numberOf(common) + 15 < numberOf(rare), `${common} ${numberOf(common)}, ${rare} ${numberOf(rare)}`);
});

test('the built page: the UI texts of every language are unpacked exactly as they are in src/i18n/', () => {
  const texts = unpackTexts(bundle);
  const files = readdirSync(join(root, 'src', 'i18n')).filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''));
  assert.deepEqual(Object.keys(texts).sort(), files.sort());
  for (const l of files) assert.deepEqual(texts[l], JSON.parse(readFileSync(join(root, 'src', 'i18n', l + '.json'), 'utf8')), l);
});

test('the built page: the WebAssembly unpacker it carries is src/unpack.wasm and unpacks the same words and texts', () => {
  assert.ok(bundle.wasm, 'the page carries a WebAssembly unpacker');
  assert.deepEqual(Buffer.from(bundle.wasm), readFileSync(join(root, 'src', 'unpack.wasm')));
  const words = allWords(), texts = unpackTexts(bundle), bands = unpackRarity(bundle); // by JavaScript: compared with the source above
  assert.ok(cmWasmUse(bundle.wasm));
  try {
    const fast = unpackWords(bundle);
    for (const l of index.cols) assert.deepEqual(fast[l], words[l], l);
    assert.deepEqual(unpackTexts(bundle), texts);
    assert.deepEqual(unpackRarity(bundle), bands);
  } finally { cmWasmUse(null); }
});

test('the built page: a single damaged bit of a block does not pass for the words or for their rarity', () => {
  const ru = index.cols.indexOf('ru'), good = allWords().ru;
  const first = 't-' + themes[0].id, codes = cmSplit(base64ToBytes(bundle.blocks.get(first)), index.cols.length + 1);
  const damaged = at => {
    const c = codes.slice();
    c[at] = Uint8Array.from(c[at]);
    c[at][c[at].length >> 1] ^= 4;
    return { ...bundle, blocks: new Map(bundle.blocks).set(first, Buffer.from(cmJoin(c)).toString('base64')) };
  };
  let got = null;
  try { got = unpackWords(damaged(ru), ['ru']).ru; } catch (e) { /* not UTF-8 or not a line per word: caught as well */ }
  if (got) assert.notDeepEqual(got, good);
  got = null;
  try { got = unpackRarity(damaged(index.cols.length)); } catch (e) { /* not a band a line: caught as well */ }
  if (got) assert.notDeepEqual(got, unpackRarity(bundle));
});
