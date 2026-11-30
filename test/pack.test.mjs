// Tests for the dictionary files and for the coder of the data blocks: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAll, parseCsv, formatCsv, cellFile, COLUMNS } from '../tools/dict-store.mjs';
import { lintFile } from '../tools/lint-dict.mjs';
import { base64ToBytes, cmModel, cmColumn, cmStart, cmRun, cmJoin, cmSplit, uiPack, uiTexts } from '../src/pack.js';
import { readCell } from '../tools/dict-store.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function rand(seed) { let a = seed >>> 0; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }

test('dictionary files: CSV with quotes and commas survives a round trip', () => {
  const rows = [['en', 'ru', 'es'], ['rock, paper', 'камень', '?'], ['say "hi"', '?', '-'], ['line', 'строка', 'línea']];
  assert.deepEqual(parseCsv(formatCsv(rows)), rows);
  assert.deepEqual(parseCsv('a,b\r\n"x,1","y""z"\r\n\r\n'), [['a', 'b'], ['x,1', 'y"z']]);
});

test('dictionary files: every cell is <group>/<theme>/<age>.csv with the full header, and passes the checker', () => {
  assert.match(cellFile('animals.7'), /dicts\/world\/animals\/7\.csv$/);
  assert.throws(() => cellFile('nosuch.7'));
  const cells = readAll();
  assert.ok(cells.size > 100);
  let concepts = 0;
  for (const [id, rows] of cells) {
    const f = cellFile(id);
    assert.equal(readFileSync(f, 'utf8').split('\n')[0], COLUMNS.join(','), id);
    assert.deepEqual(lintFile(f).errors, [], id);
    for (const r of rows) { assert.ok(r.en, id); assert.ok(!Object.values(r.t).includes('?'), id); concepts++; }
  }
  assert.ok(concepts > 10000);
});

// ---------- the coder of the dictionary columns ----------
const column = words => new TextEncoder().encode(words.join('\n') + '\n');
// packs the themes of a language one after another with one model, unpacks them the same way and compares
function roundTrip(themes, parents = []) {
  let m = cmModel(parents.length);
  const codes = themes.map((words, i) => cmColumn(m, words.length, parents.map(p => column(p[i])), column(words), null));
  m = cmModel(parents.length);
  themes.forEach((words, i) => {
    const back = cmColumn(m, words.length, parents.map(p => column(p[i])), null, codes[i]);
    assert.deepEqual(new TextDecoder().decode(back).split('\n').slice(0, -1), words, `theme ${i}`);
  });
  return codes;
}

test('a column survives packing: alone, leaning on one language and on two, theme after theme', () => {
  const ru = [['арбуз', 'банан', 'баня', '', 'ёж', 'железная дорога'], ['', '', ''], ['яблоко'], []];
  const uk = [['кавун', 'банан', 'лазня', 'щось', '', 'залізниця'], ['', 'ґанок', ''], ['яблуко'], []];
  const ja = [['スイカ', 'バナナ', '', '何か', 'ハリネズミ', '鉄道'], ['', '玄関', ''], ['りんご'], []];
  roundTrip(ru);
  roundTrip(uk, [ru]);
  roundTrip(ja, [uk, ru]);
  // long lines, every byte value a text can have, and many lines
  const r = rand(7);
  const long = [Array.from({ length: 3000 }, (_, i) => String.fromCodePoint(...Array.from({ length: 1 + Math.floor(r() * 12) }, () => 32 + Math.floor(r() * (i % 3 ? 90 : 40000))).filter(c => c < 0xD800 || c > 0xDFFF)))];
  long.push(['x'.repeat(5000), 'я'.repeat(3000)]);
  roundTrip(long);
  roundTrip(long.map(t => t.map(w => w.slice(1) + '!')), [long]);
});

test('a column unpacked a few lines at a time is the same column', () => {
  const rows = readCell('animals.7').filter(w => w.ru), ru = rows.map(w => w.ru), en = rows.map(w => w.en);
  const code = cmColumn(cmModel(1), en.length, [column(ru)], column(en), null);
  for (const lines of [1, 7, 1000]) {
    const job = cmStart(cmModel(1), en.length, [column(ru)], null, code);
    let calls = 0;
    while (!cmRun(job, lines)) calls++;
    assert.deepEqual(new TextDecoder().decode(job.out).split('\n').slice(0, -1), en, `${lines} lines at a time`);
    assert.equal(calls, Math.ceil(en.length / lines) - 1);
  }
});

test('packing is the same every time, and a kept model makes the next theme smaller', () => {
  const words = readCell('animals.7').map(w => w.ru).filter(Boolean).sort();
  const a = roundTrip([words, words]), b = roundTrip([words, words]);
  assert.deepEqual(a, b);
  assert.ok(a[1].length < a[0].length / 2, `the same words again: ${a[1].length} after ${a[0].length} bytes`);
});

test('real words: smaller than DEFLATE, and much smaller next to a close language', () => {
  const rows = readCell('animals.7').filter(w => w.ru).sort((x, y) => (x.ru < y.ru ? -1 : 1));
  const ru = rows.map(w => w.ru), uk = rows.map(w => (w.t.uk && w.t.uk !== '-' ? w.t.uk : ''));
  const size = codes => codes.reduce((s, c) => s + c.length, 0);
  const alone = size(roundTrip([uk])), leaning = size(roundTrip([uk], [[ru]]));
  assert.ok(alone < deflateRawSync(column(uk), { level: 9 }).length, 'better than DEFLATE');
  assert.ok(leaning < alone * 0.8, `Ukrainian next to Russian: ${leaning} of ${alone} bytes`);
});

test('a block: the columns of every language with their lengths, and a damaged one is noticed', () => {
  const codes = [new Uint8Array(0), Uint8Array.from([1, 2, 3]), new Uint8Array(300).fill(7), Uint8Array.from([9])];
  const block = cmJoin(codes);
  assert.deepEqual(cmSplit(block, 4).map(c => [...c]), codes.map(c => [...c]));
  assert.throws(() => cmSplit(block.subarray(0, block.length - 1), 4), /damaged/);
  assert.throws(() => cmSplit(block, 5), /damaged/);
  assert.throws(() => cmSplit(new Uint8Array(3).fill(255), 1), /damaged/);
});

test('noise instead of a column ends: with an error or with some lines, never with a hang', () => {
  const r = rand(3), noise = Uint8Array.from({ length: 2000 }, () => Math.floor(r() * 256));
  for (const code of [noise, new Uint8Array(0), new Uint8Array(5000)]) {
    try { const out = cmColumn(cmModel(0), 50, [], null, code); assert.ok(out.length <= 2 * (50 * 4096 + 65536)); } catch (e) { assert.match(e.message, /^cm: /); }
  }
  // a language that leans on a column with fewer lines than it has itself
  assert.throws(() => cmColumn(cmModel(1), 3, [column(['a'])], column(['a', 'b', 'c']), null), /short column/);
  assert.throws(() => cmColumn(cmModel(0), 1, [], column(['x'.repeat(70000)]), null), /too long/);
});

test('the texts of the UI: a language is unpacked when it is asked for, with what English has and it has not', () => {
  const texts = {
    en: { hello: 'Hello, {name}!', forms: { one: 'word', other: 'words' }, quote: 'say "hi"\nand go', themes: { animals: 'Animals' }, onlyEn: 'x' },
    ru: { hello: 'Привет, {name}!', forms: { one: 'слово', few: 'слова', many: 'слов' }, quote: 'скажи «привет»\nи иди', themes: { animals: 'Животные' } },
    ja: { hello: 'こんにちは、{name}！', forms: { other: '語' }, quote: '', themes: { animals: '動物' } },
  };
  const langs = ['en', 'ru', 'ja'], keys = Object.keys(texts.en);
  const codes = cmSplit(base64ToBytes(Buffer.from(cmJoin(uiPack(texts, langs, keys))).toString('base64')), langs.length);
  const back = uiTexts(codes, langs, keys);
  assert.deepEqual(Object.keys(back), langs);
  assert.ok('ja' in back && !('de' in back));
  assert.equal(Object.getOwnPropertyDescriptor(back, 'ja').value, undefined, 'not unpacked until asked for');
  for (const l of ['ja', 'en', 'ru']) assert.deepEqual(back[l], texts[l], l);
  assert.equal(back.ru, back.ru, 'unpacked once');
  assert.equal(back.ru.onlyEn, undefined);
});
