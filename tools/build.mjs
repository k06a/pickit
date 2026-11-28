#!/usr/bin/env node
// Builds the whole game into one compact index.html: template + styles + core + unpacker + texts + UI,
// plus compressed data blocks — UI texts of all languages before the code, one dictionary block per theme after it.
// Run: node tools/build.mjs [--no-minify]
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, inflateRawSync, gzipSync } from 'node:zlib';
import { checkEntry } from './lint-dict.mjs';
import { cellIds, readCell, LANGS, NONE, META } from './dict-store.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(root, p), 'utf8');
const URL = 'https://k06a.github.io/pickit/';
const REPO = 'https://github.com/k06a/pickit';
// Version: VERSION holds the last published one; "--release" raises the last number (0.1.0 → 0.1.1) for a build
// that will be published and tagged v<version>. Every build stamps its own date and time.
let version = readFileSync(join(root, 'VERSION'), 'utf8').trim();
if (process.argv.includes('--release')) {
  const v = version.split('.').map(Number);
  version = `${v[0]}.${v[1]}.${v[2] + 1}`;
  writeFileSync(join(root, 'VERSION'), version + '\n');
}
const BUILD = { version, at: new Date().toISOString(), tag: `${REPO}/releases/tag/v${version}` };
const minify = !process.argv.includes('--no-minify');
const kb = n => (n / 1024).toFixed(0) + ' KB';
// Data blocks are DEFLATE streams. A release ("--release", or "--zopfli" to try) squeezes them with Zopfli, the
// npm package @gfx/zopfli (WebAssembly, installed by "npm install" like esbuild): many times slower to pack, the
// same format and the same unpacker, about 6% smaller. Every block is packed in its own thread, unpacked and
// compared with the source; packed blocks are kept in build/zcache, so an unchanged theme costs nothing.
const zlibPack = buf => deflateRawSync(buf, { level: 9, memLevel: 9 });
const ZOPFLI = process.argv.includes('--release') || process.argv.includes('--zopfli');
let zopfliPath = null, zopfliUsed = 0;
if (ZOPFLI) {
  try { zopfliPath = createRequire(import.meta.url).resolve('@gfx/zopfli'); }
  catch (e) { console.log('@gfx/zopfli is not installed (npm install): data blocks packed with zlib'); }
}
const zopfliPack = buf => new Promise((resolve, reject) => {
  const w = new Worker(`const { parentPort, workerData } = require('node:worker_threads');
    require(workerData.lib).deflateAsync(workerData.buf, { numiterations: 1000 }).then(out => parentPort.postMessage(out));`,
  { eval: true, workerData: { lib: zopfliPath, buf } });
  w.once('message', out => resolve(Buffer.from(out)));
  w.once('error', reject);
});
// at most one packing thread per processor
let running = 0;
const waiting = [];
const slot = async job => {
  if (running >= Math.max(1, availableParallelism() - 1)) await new Promise(r => waiting.push(r));
  running++;
  try { return await job(); } finally { running--; const next = waiting.shift(); if (next) next(); }
};
async function pack(text) {
  const buf = Buffer.from(text, 'utf8'), small = zlibPack(buf);
  if (!zopfliPath) return small.toString('base64');
  const dir = join(root, 'build', 'zcache'), f = join(dir, createHash('sha256').update(buf).digest('hex') + '.z');
  try {
    if (!existsSync(f)) {
      const out = await slot(() => zopfliPack(buf));
      mkdirSync(dir, { recursive: true });
      writeFileSync(f, out);
    }
    const z = readFileSync(f);
    if (z.length < small.length && inflateRawSync(z).equals(buf)) { zopfliUsed++; return z.toString('base64'); }
  } catch (e) { console.log('  Zopfli failed for a block, zlib used: ' + e.message); }
  return small.toString('base64');
}

let esbuild = null;
if (minify) {
  try { esbuild = await import('esbuild'); }
  catch (e) { console.log('esbuild is not installed (npm install), building without minification'); }
}

// ---------- dictionaries: cells in theme order, words sorted inside a cell ----------
// dicts/<group>/<theme>/<age>.csv (tools/dict-store.mjs): the Russian words of a cell sorted, then its concepts that
// have no Russian word. A cell of a language is empty when the word is not translated yet ("?") or the language has
// no word for it ("-"): the game skips both.
const themes = META;
// themes in the order of the decks screen, top to bottom: group by group; the page is laid out in this order too
const themeOrder = themes.groups.flatMap(g => themes.themes.filter(t => t.group === g.id));
const order = themeOrder.flatMap(t => t.ages.map(a => `${t.id}.${a}`));
const cells = [];
const problems = [];
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
for (const id of order) {
  const rows = readCell(id), age = +id.split('.')[1];
  const ru = rows.filter(r => r.ru), ok = ru.filter(r => !checkEntry(r.ru, r.en, age).length);
  if (ok.length < ru.length) problems.push(`${id} (${ru.length - ok.length} invalid entries dropped)`);
  const words = ok.sort((a, b) => a.ru.localeCompare(b.ru, 'ru')).concat(rows.filter(r => !r.ru).sort((a, b) => cmp(a.en, b.en)));
  if (words.length) cells.push({ id, words });
}
const all = cells.flatMap(c => c.words);
const columns = { ru: all.map(w => w.ru), en: all.map(w => w.en) };
for (const lang of LANGS.slice().sort()) {
  const col = all.map(w => (w.t[lang] && w.t[lang] !== NONE ? w.t[lang] : ''));
  if (col.some(Boolean)) columns[lang] = col;
}
// A card language is offered once it has enough words to play; the game only draws words that exist in every
// chosen card language, so languages can be finished gradually
const MIN_WORDS = 300;
const counts = Object.fromEntries(Object.entries(columns).map(([l, c]) => [l, c.filter(Boolean).length]));
const coverage = Object.fromEntries(Object.entries(counts).map(([l, n]) => [l, n / Math.max(1, all.length)]));
const langs = Object.keys(columns).filter(l => counts[l] >= MIN_WORDS);
// Inside a block the languages that share words sit next to each other, which packs about 3% better
const NEAR = ['ru', 'uk', 'be', 'en', 'de', 'fr', 'es', 'pt', 'it', 'tr', 'id', 'fil', 'sw', 'vi', 'zh', 'ja', 'ko', 'th', 'ar', 'fa', 'ur', 'hi', 'mr', 'pa', 'bn', 'ta', 'te'];
const cols = langs.slice().sort((a, b) => (NEAR.indexOf(a) + 1 || 99) - (NEAR.indexOf(b) + 1 || 99));
const DICT_INDEX = { cells: cells.map(c => [c.id, c.words.length]), langs, cols, counts: Object.fromEntries(langs.map(l => [l, counts[l]])) };

// ---------- UI texts of all languages ----------
const TEXT = {};
for (const f of readdirSync(join(root, 'src', 'i18n')).filter(f => f.endsWith('.json')).sort()) TEXT[f.replace('.json', '')] = JSON.parse(read('src/i18n/' + f));

// ---------- data blocks ----------
// One block per theme, in the order of the decks screen, so the page can be played while it is still loading:
// the code comes before the blocks, and a theme can be chosen as soon as its block has arrived. A block holds the
// words of the theme language by language (DICT_INDEX.cols), every language the same number of lines: the words of
// its youngest age first. An empty line: the language has no such word (yet).
const themeBlocks = [];
{
  let at = 0;
  for (const th of themeOrder) {
    const n = cells.filter(c => c.id.split('.')[0] === th.id).reduce((s, c) => s + c.words.length, 0);
    if (n) themeBlocks.push(['t-' + th.id, cols.map(l => columns[l].slice(at, at + n).join('\n')).join('\n')]);
    at += n;
  }
  if (at !== all.length) throw new Error('theme blocks do not cover the dictionaries');
}
const sources = [['ui', JSON.stringify(TEXT)], ...themeBlocks];
const blocks = Object.fromEntries(await Promise.all(sources.map(async ([id, text]) => [id, await pack(text)])));
const blockHtml = id => `<script type="application/octet-stream" id="dz-${id}">${blocks[id]}</script>`;
const uiHtml = blockHtml('ui');
const dataHtml = themeBlocks.map(([id]) => blockHtml(id)).join('\n') + '\n<i id="dz-end" hidden></i>';

// ---------- styles: all sizes in rem, so the whole UI scales with one number ----------
// (inside @media conditions px stay: rem there is always 16px)
let css = read('src/style.css').replace(/@media[^{]+\{|(-?\d*\.?\d+)px/g, (m, n) => (n === undefined ? m : +(n / 16).toFixed(4) + 'rem'));

// ---------- code ----------
const strip = s => s.replace(/^export /gm, '');
let js = [
  '(function () {',
  "'use strict';",
  `const THEMES = ${JSON.stringify(themes)};`,
  `const BUILD = ${JSON.stringify(BUILD)};`,
  `const DICT_INDEX = ${JSON.stringify(DICT_INDEX)};`,
  strip(read('src/pack.js')),
  "const TEXT = JSON.parse(new TextDecoder().decode(inflateRaw(base64ToBytes(document.getElementById('dz-ui').textContent.trim()))));",
  strip(read('src/core.js')),
  strip(read('src/flip.js')),
  read('src/i18n.js'),
  read('src/app.js'),
  '})();',
].join('\n');

if (esbuild) {
  const target = ['safari15', 'chrome80', 'firefox78', 'edge80']; // iOS 15+, Android Chrome 80+
  js = (await esbuild.transform(js, { minify: true, target, charset: 'utf8', legalComments: 'none' })).code.trim();
  css = (await esbuild.transform(css, { loader: 'css', minify: true, target, charset: 'utf8' })).code.trim();
}

let html = read('src/template.html')
  .replace('/*CSS*/', () => css)
  .replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script'))
  .replace('/*UI*/', () => uiHtml)
  .replace('/*DATA*/', () => dataHtml)
  .replaceAll('/*URL*/', URL)
  // the favicon: the hat with the name on the background of the game (design/brand/icon.svg), inside the file
  .replace('/*ICON*/', 'data:image/svg+xml,' + encodeURIComponent(read('design/brand/icon.svg').trim()).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%22/g, "'"));
if (minify) html = html.replace(/\n\s*/g, '\n').replace(/>\n</g, '><');

writeFileSync(join(root, 'index.html'), html);

const total = Buffer.byteLength(html);
console.log(`index.html: ${kb(total)} (over the network with gzip ≈ ${kb(gzipSync(html, { level: 9 }).length)})`);
console.log(`  dictionaries: ${cells.length} cells, ${all.length} words; word languages: ${langs.join(', ')}`);
console.log(`  card language coverage: ${Object.entries(coverage).filter(([l]) => l !== 'ru' && l !== 'en').map(([l, c]) => `${l} ${Math.round(c * 100)}%${langs.includes(l) ? '' : ' (not offered)'}`).join(', ')}`);
if (zopfliPath) console.log(`  Zopfli packed ${zopfliUsed} of ${sources.length} data blocks`);
console.log(`  data: ${Object.entries(blocks).map(([l, b]) => `${l} ${kb(b.length)}`).join(', ')}`);
console.log(`  UI languages: ${Object.keys(TEXT).join(', ')}`);
console.log(`  code: ${kb(Buffer.byteLength(js))}, styles: ${kb(Buffer.byteLength(css))}${esbuild ? ' (minified)' : ''}`);
if (problems.length) console.log('Dictionary problems: ' + problems.join(', '));
