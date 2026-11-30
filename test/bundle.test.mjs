// The built page gives back what went into it: every word of every language and every UI text is unpacked from
// index.html the way the game does it (tools/bundle.mjs) and compared with dicts/ and src/i18n/.
// node --test builds the page into a temporary file first; BUNDLE=<file> checks a page that is already built
// (the release does it with the index.html it is about to publish).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBundle, unpackWords, unpackTexts } from '../tools/bundle.mjs';
import { cellIds, readCell, LANGS, NONE } from '../tools/dict-store.mjs';
import { checkEntry } from '../tools/lint-dict.mjs';
import { base64ToBytes, cmSplit, cmJoin, cmWasmUse } from '../src/pack.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let html;
if (process.env.BUNDLE) html = readFileSync(resolve(process.env.BUNDLE), 'utf8');
else {
  const dir = mkdtempSync(join(tmpdir(), 'pickit-bundle-'));
  try {
    execFileSync(process.execPath, [join(root, 'tools', 'build.mjs'), '--out=' + join(dir, 'index.html')], { stdio: ['ignore', 'ignore', 'inherit'] });
    html = readFileSync(join(dir, 'index.html'), 'utf8');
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

test('the built page: every theme has its block, in the order of the index, and the page is whole', () => {
  assert.deepEqual([...bundle.blocks.keys()], ['ui', ...themes.map(th => 't-' + th.id)]);
  assert.ok(bundle.whole, 'the end mark comes after the last block');
  for (const b of bundle.blocks.values()) assert.match(b, /^[A-Za-z0-9+/]+=*$/);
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

test('the built page: the UI texts of every language are unpacked exactly as they are in src/i18n/', () => {
  const texts = unpackTexts(bundle);
  const files = readdirSync(join(root, 'src', 'i18n')).filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''));
  assert.deepEqual(Object.keys(texts).sort(), files.sort());
  for (const l of files) assert.deepEqual(texts[l], JSON.parse(readFileSync(join(root, 'src', 'i18n', l + '.json'), 'utf8')), l);
});

test('the built page: the WebAssembly unpacker it carries is src/unpack.wasm and unpacks the same words and texts', () => {
  assert.ok(bundle.wasm, 'the page carries a WebAssembly unpacker');
  assert.deepEqual(Buffer.from(bundle.wasm), readFileSync(join(root, 'src', 'unpack.wasm')));
  const words = allWords(), texts = unpackTexts(bundle); // by JavaScript: compared with the source above
  assert.ok(cmWasmUse(bundle.wasm));
  try {
    const fast = unpackWords(bundle);
    for (const l of index.cols) assert.deepEqual(fast[l], words[l], l);
    assert.deepEqual(unpackTexts(bundle), texts);
  } finally { cmWasmUse(null); }
});

test('the built page: a single damaged bit of a block does not pass for the words', () => {
  const ru = index.cols.indexOf('ru'), good = allWords().ru;
  const first = 't-' + themes[0].id, codes = cmSplit(base64ToBytes(bundle.blocks.get(first)), index.cols.length);
  codes[ru] = Uint8Array.from(codes[ru]);
  codes[ru][codes[ru].length >> 1] ^= 4;
  const bad = { ...bundle, blocks: new Map(bundle.blocks).set(first, Buffer.from(cmJoin(codes)).toString('base64')) };
  let got = null;
  try { got = unpackWords(bad, ['ru']).ru; } catch (e) { /* not UTF-8 or not a line per word: caught as well */ }
  if (got) assert.notDeepEqual(got, good);
});
