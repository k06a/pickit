// Tests for dictionary packing and the built-in DEFLATE decoder: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, constants } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAll, parseCsv, formatCsv, cellFile, COLUMNS } from '../tools/dict-store.mjs';
import { lintFile } from '../tools/lint-dict.mjs';
import { inflateRaw, base64ToBytes } from '../src/pack.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function rand(seed) { let a = seed >>> 0; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }

test('decoder matches zlib across data and compression levels', () => {
  const r = rand(1);
  const samples = [
    new Uint8Array(0),
    new TextEncoder().encode('а'.repeat(100000)),
    new TextEncoder().encode('кот\tcat\nсобака\tdog\n'.repeat(500)),
    Uint8Array.from({ length: 70000 }, () => Math.floor(r() * 256)),           // incompressible → stored blocks
    Uint8Array.from({ length: 50000 }, () => 97 + Math.floor(r() * 4)),        // highly compressible
  ];
  for (const s of samples) for (const level of [0, 1, 6, 9]) {
    for (const strategy of [constants.Z_DEFAULT_STRATEGY, constants.Z_FIXED, constants.Z_HUFFMAN_ONLY]) {
      const z = deflateRawSync(s, { level, strategy });
      assert.deepEqual(Buffer.from(inflateRaw(z)), Buffer.from(s), `len=${s.length} level=${level} strategy=${strategy}`);
    }
  }
});

test('corrupted data throws instead of hanging', () => {
  const z = deflateRawSync(new TextEncoder().encode('шляпа '.repeat(1000)));
  assert.throws(() => inflateRaw(z.subarray(0, z.length >> 1)));
});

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

test('a theme block: language by language, the same number of lines each, empty where there is no word', async () => {
  const { themeColumns } = await import('../src/pack.js');
  const langs = ['ru', 'en', 'ja'];
  const text = ['кот', 'пёс', '', 'cat', 'dog', 'zest', '猫', '', ''].join('\n');
  const d = themeColumns(text, langs, 3);
  assert.deepEqual(d, { ru: ['кот', 'пёс', ''], en: ['cat', 'dog', 'zest'], ja: ['猫', '', ''] });
  // through the game's own unpacker, as in the page
  const packed = deflateRawSync(Buffer.from(text, 'utf8'), { level: 9 });
  assert.deepEqual(themeColumns(new TextDecoder().decode(inflateRaw(new Uint8Array(packed))), langs, 3), d);
  // one word, and a block that does not match the index
  assert.deepEqual(themeColumns('a\nb', ['x', 'y'], 1), { x: ['a'], y: ['b'] });
  assert.throws(() => themeColumns(text, langs, 2), /expected 6/);
  assert.throws(() => themeColumns(text, ['ru', 'en'], 3), /expected 6/);
});
