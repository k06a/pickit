// Tests for the dictionary files and for the coder of the data blocks: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAll, parseCsv, formatCsv, cellFile, HEADER, rarityCuts, rarityLevel, cellRarity } from '../tools/dict-store.mjs';
import { lintFile } from '../tools/lint-dict.mjs';
import { base64ToBytes, cmModel, cmColumn, cmStart, cmRun, cmJoin, cmSplit, uiPack, uiTexts, rareModel, rareColumn, rareLevels } from '../src/pack.js';
import { rarityScore, byHand } from '../tools/rarity.mjs';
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
    assert.equal(readFileSync(f, 'utf8').split('\n')[0], HEADER.join(','), id);
    assert.deepEqual(lintFile(f).errors, [], id);
    for (const r of rows) { assert.ok(r.en, id); assert.ok(!Object.values(r.t).includes('?'), id); assert.ok(r.rarity === undefined || (Number.isInteger(r.rarity) && r.rarity >= 0 && r.rarity <= 100), id); concepts++; }
  }
  assert.ok(concepts > 10000);
});

test('dictionary files: the rarity column holds a whole number from 0 to 100 or "?", and the checker says so', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pickit-lint-'));
  try {
    mkdirSync(join(dir, 'animals'));
    const f = join(dir, 'animals', '7.csv'), row = (en, ru, rarity) => [en, ru, ...HEADER.slice(2, -1).map(() => '?'), rarity];
    const lint = rarities => { writeFileSync(f, formatCsv([HEADER, ...rarities.map((v, i) => row(['cat', 'dog', 'fox', 'owl'][i], ['кот', 'пёс', 'лиса', 'сова'][i], v))])); return lintFile(f).errors; };
    assert.deepEqual(lint(['0', '57', '100', '?']), []);
    for (const bad of ['101', '-1', '5.5', 'rare', '007']) assert.equal(lint(['12', bad]).filter(e => e.startsWith('3:') && e.includes('rarity')).length, 1, bad);
    writeFileSync(f, formatCsv([HEADER.slice(0, -1), row('cat', 'кот', '5').slice(0, -1)]));
    assert.ok(lintFile(f).errors.some(e => e.includes('header')), 'a file without the column is not a dictionary');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- the rarity of the words ----------
test('rarity: a number set by hand stands in its row and in dicts/rarity-by-hand.csv alike, so a recount keeps it', () => {
  const cells = readAll(), hand = byHand();
  assert.ok(hand.size > 0);
  for (const [key, h] of hand) {
    const [id, en] = key.split('\t'), row = (cells.get(id) || []).find(r => r.en === en);
    assert.ok(row, `dicts/rarity-by-hand.csv: there is no "${en}" in ${id}`);
    assert.equal(row.ru, h.ru, `${id}, "${en}": the Russian word`);
    assert.equal(row.rarity, h.rarity, `${id}, "${en}" (${h.ru}): the number of the row and the number set by hand`);
  }
  // a file that is not such a list is refused, not half read
  const dir = mkdtempSync(join(tmpdir(), 'pickit-hand-'));
  try {
    const f = join(dir, 'h.csv'), read = text => { writeFileSync(f, text); return byHand(f); };
    assert.deepEqual([...read('cell,en,ru,rarity\nhome.7,clothespin,прищепка,52\n')], [['home.7\tclothespin', { ru: 'прищепка', rarity: 52 }]]);
    assert.throws(() => read('en,ru,rarity\nclothespin,прищепка,52\n'), /header/);
    assert.throws(() => read('cell,en,ru,rarity\nhome.7,clothespin,прищепка,many\n'), /whole number/);
    assert.throws(() => read('cell,en,ru,rarity\nhome.7,clothespin,прищепка,52\nhome.7,clothespin,прищепка,60\n'), /twice/);
    assert.equal(byHand(join(dir, 'none.csv')).size, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('rarity: a number from how often the word is met, Russian lowering it freely and raising it a little', () => {
  const every = z => ({ en: z, ru: z - 0.67, es: z, fr: z, de: z - 0.5, it: z, pt: z });
  // the same place in every language: 6.5 on the scale of English is 0, 1.0 is 100 (the rarest words of the lists
  // stop a little short of it: the list of a language that counts every word form ends higher on that scale)
  assert.ok(rarityScore(every(6.5)) <= 3);
  assert.ok(Math.abs(rarityScore(every(3.75)) - 50) <= 3);
  assert.ok(rarityScore(every(1)) >= 90);
  assert.ok(rarityScore(every(5)) < rarityScore(every(4)) && rarityScore(every(4)) < rarityScore(every(3)));
  // a word no list knows is as rare as the rarest ones, not rarer than the scale
  assert.equal(rarityScore({ en: 0, ru: 0, es: 0, fr: 0, de: 0 }), rarityScore({ en: 1, ru: 1, es: 1, fr: 1, de: 1 }));
  // one language where the word is also something else does not decide
  assert.equal(rarityScore({ ...every(3), fr: 6 }), rarityScore({ ...every(3), fr: 3.2 }));
  // a rare Russian word of a common concept is rarer; a common Russian word of a rare concept is only a little more common
  const common = rarityScore(every(4.5)), rare = rarityScore(every(2.5));
  assert.ok(rarityScore({ ...every(4.5), ru: 0 }) > common + 15);
  const up = rarityScore({ ...every(2.5), ru: 6 });
  assert.ok(up < rare && up >= rare - 15);
  // no Russian word: the other languages alone; nothing known: no number
  assert.equal(rarityScore({ en: 4, es: 4 }), rarityScore({ en: 4, es: 4, ru: 4 - 0.67 }));
  assert.equal(rarityScore({}), undefined);
  // 7+ age prior caps spoken household words known in corpora below the 75 exotic threshold, and expanded SCALE works
  assert.equal(rarityScore({ en: 1.8, ru: 1.5, tr: 2.0, ko: 2.0, pl: 1.9 }, 7), 74);
});

test('rarity bands: about the same number of concepts in each, one rarity never split, new words in the middle', () => {
  const r = rand(3), values = Array.from({ length: 5000 }, () => Math.round(20 + 60 * (r() + r() + r()) / 3));
  const cuts = rarityCuts(values, 20), sizes = new Array(20).fill(0);
  assert.equal(cuts.length, 19);
  for (let i = 1; i < cuts.length; i++) assert.ok(cuts[i] >= cuts[i - 1]);
  for (const v of values) sizes[rarityLevel(cuts, v)]++;
  for (const n of sizes) assert.ok(n > 100 && n < 500, sizes.join());
  assert.equal(rarityLevel(cuts, 0), 0);
  assert.equal(rarityLevel(cuts, 100), 19);
  for (let v = 1; v <= 100; v++) assert.ok(rarityLevel(cuts, v) >= rarityLevel(cuts, v - 1));
  assert.deepEqual(rarityCuts([5, 5, 5, 5], 2), [5]); // all the same: one band holds them all
  assert.equal(rarityLevel([5], 5), 1);
  assert.deepEqual(cellRarity([{ rarity: 10 }, {}, { rarity: 70 }, { rarity: 40 }, {}]), [10, 40, 70, 40, 40]);
  assert.deepEqual(cellRarity([{}, {}]), [50, 50]);
  assert.deepEqual(cellRarity([{ rarity: 0 }, { rarity: 100 }]), [0, 100]);
});

test('rarity bands survive packing theme after theme, and what is not a band a line is refused', () => {
  const r = rand(11), themes = [300, 1, 0, 2500].map(n => Uint8Array.from({ length: n }, () => Math.floor(r() * 20)));
  let m = rareModel();
  const codes = themes.map(t => cmColumn(m, t.length, [], rareColumn(t), null));
  m = rareModel();
  themes.forEach((t, i) => assert.deepEqual(rareLevels(cmColumn(m, t.length, [], null, codes[i]), t.length, 20), t, `theme ${i}`));
  assert.ok(codes[3].length < 2500 * 5 / 8, 'no more than the bits of a band a word');
  const col = rareColumn(Uint8Array.of(0, 19, 7));
  assert.deepEqual([...rareLevels(col, 3, 20)], [0, 19, 7]);
  assert.throws(() => rareLevels(col, 2, 20), /damaged/); // more lines than words
  assert.throws(() => rareLevels(col, 4, 20), /damaged/);
  assert.throws(() => rareLevels(col, 3, 19), /damaged/); // a band the page has not
  assert.throws(() => rareLevels(Uint8Array.of(97, 10, 98, 98, 99, 10), 3, 20), /damaged/); // two letters on a line
  assert.throws(() => rareLevels(Uint8Array.of(96, 10), 1, 20), /damaged/);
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
