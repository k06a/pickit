#!/usr/bin/env node
// Builds the whole game into one compact index.html: template + styles + core + unpacker + texts + UI,
// plus compressed data blocks — UI texts of all languages before the code, one dictionary block per theme after it.
// Next to it goes sw.js (src/sw.js with the version in it): the worker that keeps the page for playing offline.
// Run: node tools/build.mjs [--no-minify] [--release] [--out=<file>]     (the file to write instead of index.html)
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { checkEntry } from './lint-dict.mjs';
import { pageNotes, stampNotes } from './notes.mjs';
import { cellIds, readCell, LANGS, NONE, META, cellRarity, rarityCuts, rarityLevel } from './dict-store.mjs';
import { cmModel, cmColumn, cmJoin, cmSplit, uiPack, uiTexts, rareModel, rareColumn, rareLevels } from '../src/pack.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(root, p), 'utf8');
const URL = 'https://k06a.github.io/pickit/';
const REPO = 'https://github.com/k06a/pickit';
// Version: VERSION holds the last published one; "--release" raises the last number (0.1.0 → 0.1.1) for a build
// that will be published and tagged v<version>. Every build stamps its own date and time.
let version = readFileSync(join(root, 'VERSION'), 'utf8').trim();
const release = process.argv.includes('--release');
if (release) {
  const v = version.split('.').map(Number);
  version = `${v[0]}.${v[1]}.${v[2] + 1}`;
}
// What is new, for the players (src/notes.json, tools/notes.mjs): the newest entries go into the page as they are,
// in every language. The entry of the coming release says "next"; a release writes its number there at the end.
const NOTES = pageNotes(version, release);
const BUILD = { version, at: new Date().toISOString(), tag: `${REPO}/releases/tag/v${version}` };
const minify = !process.argv.includes('--no-minify');
const kb = n => (n / 1024).toFixed(0) + ' KB';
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
let rarityUnknown = 0;
for (const id of order) {
  const rows = readCell(id), age = +id.split('.')[1];
  const ru = rows.filter(r => r.ru), ok = ru.filter(r => !checkEntry(r.ru, r.en, age).length);
  if (ok.length < ru.length) problems.push(`${id} (${ru.length - ok.length} invalid entries dropped)`);
  const words = ok.sort((a, b) => a.ru.localeCompare(b.ru, 'ru')).concat(rows.filter(r => !r.ru).sort((a, b) => cmp(a.en, b.en)));
  rarityUnknown += words.filter(w => w.rarity === undefined).length;
  cellRarity(words).forEach((v, i) => { words[i].rare = v; });
  if (words.length) cells.push({ id, words });
}
if (rarityUnknown) problems.push(`${rarityUnknown} concepts have no rarity yet and count as the middle of their decks (node tools/rarity.mjs)`);
const all = cells.flatMap(c => c.words);
// The rarity of a word (the last column of the files, 0 … 100) goes into the page as one of RARE bands of about the
// same number of words, 0 the most common: what the rarity slider of the decks screen moves by
const RARE = 20;
const rareCuts = rarityCuts(all.map(w => w.rare), RARE);
const rare = all.map(w => rarityLevel(rareCuts, w.rare));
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
const NEAR = ['ru', 'uk', 'be', 'pl', 'en', 'nl', 'de', 'fr', 'es', 'pt', 'it', 'ro', 'tr', 'az', 'uz', 'ku', 'id', 'ms', 'fil', 'sw', 'om', 'ha', 'yo', 'ig', 'vi', 'zh', 'yue', 'ja', 'ko', 'my', 'th', 'km', 'am', 'ar', 'fa', 'ps', 'ur', 'hi', 'gu', 'mr', 'pa', 'bn', 'or', 'ta', 'ml', 'te', 'kn'];
const cols = langs.slice().sort((a, b) => (NEAR.indexOf(a) + 1 || 99) - (NEAR.indexOf(b) + 1 || 99));
// The languages a language leans on when its words are packed (cmColumn in src/pack.js): the same word in a close
// language is the best hint of how it is spelled, and the game has to unpack those languages first. Russian and
// English lean on nothing: every game needs them anyway (a word is known by its Russian or English spelling).
// Measured pair by pair on the dictionaries of 0.1.22; a new language leans on English until it is measured.
const LEAN = {
  ru: [], en: [], th: [], ar: [], hi: [], am: [], my: [], km: [],
  uk: ['ru'], be: ['ru'], pl: ['uk', 'en'], nl: ['de', 'en'],
  fr: ['en', 'es'], pt: ['es', 'en'], it: ['es', 'en'], ro: ['it', 'fr'],
  az: ['tr'], uz: ['tr'], ku: ['tr'], ms: ['id'],
  ha: ['en'], yo: ['en'], ig: ['en'], om: ['en'],
  yue: ['zh'], ja: ['zh'], ko: ['ja', 'zh'],
  fa: ['ar'], ur: ['fa'], ps: ['fa', 'ur'],
  gu: ['hi'], mr: ['hi'], pa: ['hi'], bn: ['hi'], or: ['bn', 'hi'], te: ['hi'], kn: ['te'], ta: ['hi'], ml: ['ta'],
};
const lean = Object.fromEntries(cols.map(l => [l, (LEAN[l] || ['en']).filter(p => cols.includes(p))]));
{
  const depth = (l, seen = []) => { if (seen.includes(l)) throw new Error('languages lean on each other in a circle: ' + [...seen, l].join(' → ')); return Math.max(0, ...lean[l].map(p => 1 + depth(p, [...seen, l]))); };
  cols.forEach(l => depth(l));
}
const DICT_INDEX = { cells: cells.map(c => [c.id, c.words.length]), langs, cols, lean: Object.fromEntries(Object.entries(lean).filter(([, p]) => p.length)), counts: Object.fromEntries(langs.map(l => [l, counts[l]])), rare: RARE };

// ---------- UI texts of all languages ----------
const TEXT = {};
for (const f of readdirSync(join(root, 'src', 'i18n')).filter(f => f.endsWith('.json')).sort()) TEXT[f.replace('.json', '')] = JSON.parse(read('src/i18n/' + f));

// ---------- data blocks ----------
// One block per theme, in the order of the decks screen, so the page can be played while it is still loading:
// the code comes before the blocks, and a theme can be chosen as soon as its block has arrived. A block holds the
// words of the theme language by language (DICT_INDEX.cols), every language the same number of lines: the words of
// its youngest age first. An empty line: the language has no such word (yet). Every language of a block is coded on
// its own (a column), so the game unpacks only the languages it plays; a language keeps its model from block to
// block, in the order of the page. After the languages comes one more column: the rarity band of every word.
const themeBlocks = [];
{
  let at = 0;
  for (const th of themeOrder) {
    const n = cells.filter(c => c.id.split('.')[0] === th.id).reduce((s, c) => s + c.words.length, 0);
    if (n) themeBlocks.push({ id: 't-' + th.id, n, col: Object.fromEntries(cols.map(l => [l, Buffer.from(columns[l].slice(at, at + n).join('\n') + '\n', 'utf8')])), rare: rare.slice(at, at + n) });
    at += n;
  }
  if (at !== all.length) throw new Error('theme blocks do not cover the dictionaries');
  if (cols.some(l => columns[l].some(w => w.includes('\n')))) throw new Error('a word with a line break in it');
}
// The columns of a language, theme by theme: packed, unpacked again and compared with the source. A few seconds for
// all the languages; kept in build/zcache by what went in (the words, the languages leaned on and the coder itself).
const packSrc = read('src/pack.js');
const zcacheDir = join(root, 'build', 'zcache');
const usedCache = new Set();
let cmCached = 0;
function packLanguage(l) {
  const par = lean[l], key = createHash('sha256').update(packSrc).update('\0' + l + '\0' + par.join());
  for (const b of themeBlocks) { key.update('\0' + b.n + '\0'); for (const x of [l, ...par]) key.update(b.col[x]); }
  const name = key.digest('hex') + '.cm', f = join(zcacheDir, name);
  usedCache.add(name);
  if (existsSync(f)) { try { const got = cmSplit(readFileSync(f), themeBlocks.length); cmCached++; return got; } catch (e) { /* a damaged file: pack again */ } }
  let m = cmModel(par.length);
  const codes = themeBlocks.map(b => cmColumn(m, b.n, par.map(p => b.col[p]), b.col[l], null));
  m = cmModel(par.length);
  themeBlocks.forEach((b, i) => { if (!Buffer.from(cmColumn(m, b.n, par.map(p => b.col[p]), null, codes[i])).equals(b.col[l])) throw new Error(`the words of ${l} in ${b.id} do not survive packing`); });
  mkdirSync(zcacheDir, { recursive: true });
  writeFileSync(f, cmJoin(codes));
  return codes;
}
const cmCodes = cols.map(packLanguage); // [language][theme]
if (existsSync(zcacheDir)) for (const f of readdirSync(zcacheDir)) if (f.endsWith('.cm') && !usedCache.has(f)) rmSync(join(zcacheDir, f), { force: true });
// The rarity bands, theme by theme with one small model: packed, unpacked again and compared
let rareCodes;
{
  let m = rareModel();
  rareCodes = themeBlocks.map(b => cmColumn(m, b.n, [], rareColumn(b.rare), null));
  m = rareModel();
  themeBlocks.forEach((b, i) => { if (rareLevels(cmColumn(m, b.n, [], null, rareCodes[i]), b.n, RARE).join() !== b.rare.join()) throw new Error(`the rarity of ${b.id} does not survive packing`); });
}
// The texts of the UI: packed language by language with the same coder (uiPack in src/pack.js), English first
const UI = { langs: ['en', ...Object.keys(TEXT).filter(l => l !== 'en')], keys: Object.keys(TEXT.en) };
for (const l of UI.langs) { const extra = Object.keys(TEXT[l]).filter(k => !UI.keys.includes(k)); if (extra.length) throw new Error(`src/i18n/${l}.json has keys English has not: ${extra.join(', ')}`); }
const uiCodes = uiPack(TEXT, UI.langs, UI.keys);
{
  const back = uiTexts(uiCodes, UI.langs, UI.keys);
  for (const l of UI.langs) if (JSON.stringify(back[l]) !== JSON.stringify(TEXT[l])) throw new Error(`the texts of ${l} do not survive packing`);
}
const blocks = { ui: Buffer.from(cmJoin(uiCodes)).toString('base64') };
themeBlocks.forEach((b, i) => { blocks[b.id] = Buffer.from(cmJoin([...cmCodes.map(c => c[i]), rareCodes[i]])).toString('base64'); });
const dictText = themeBlocks.reduce((s, b) => s + cols.reduce((x, l) => x + b.col[l].length, 0), 0);
const dictPacked = cmCodes.reduce((s, c) => s + c.reduce((x, y) => x + y.length, 0), 0);
const blockHtml = id => `<script type="application/octet-stream" id="dz-${id}">${blocks[id]}</script>`;
// the notes are plain JSON, not packed: the worker of a new version reads them out of its page for the page of the
// old one (src/sw.js), and neither may depend on how the other unpacks
const notesHtml = `<script type="application/json" id="notes">${JSON.stringify(NOTES).replace(/</g, '\\u003c')}</script>`;
const uiHtml = blockHtml('ui') + '\n' + notesHtml;
const dataHtml = themeBlocks.map(b => blockHtml(b.id)).join('\n') + '\n<i id="dz-end" hidden></i>';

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
  "const NOTES = JSON.parse(document.getElementById('notes').textContent);",
  `const DICT_INDEX = ${JSON.stringify(DICT_INDEX)};`,
  strip(read('src/pack.js')),
  // the unpacker in WebAssembly (src/unpack.c), a few kilobytes: before the first text is unpacked
  `cmWasmUse(base64ToBytes(${JSON.stringify(readFileSync(join(root, 'src', 'unpack.wasm')).toString('base64'))}));`,
  `const UI = ${JSON.stringify(UI)};`,
  "const TEXT = uiTexts(cmSplit(base64ToBytes(document.getElementById('dz-ui').textContent.trim()), UI.langs.length), UI.langs, UI.keys);",
  strip(read('src/core.js')),
  strip(read('src/flip.js')),
  strip(read('src/press.js')),
  read('src/i18n.js'),
  read('src/app.js'),
  '})();',
].join('\n');

const target = ['safari15', 'chrome80', 'firefox78', 'edge80']; // iOS 15+, Android Chrome 80+
if (esbuild) {
  js = (await esbuild.transform(js, { minify: true, target, charset: 'utf8', legalComments: 'none' })).code.trim();
  css = (await esbuild.transform(css, { loader: 'css', minify: true, target, charset: 'utf8' })).code.trim();
}

let html = read('src/template.html')
  .replace('/*CSS*/', () => css)
  .replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script'))
  .replace('/*UI*/', () => uiHtml)
  .replace('/*DATA*/', () => dataHtml)
  .replaceAll('/*URL*/', URL)
  .replace('/*VERSION*/', version)
  // the favicon: the hat with the name on the background of the game (design/brand/icon.svg), inside the file
  .replace('/*ICON*/', 'data:image/svg+xml,' + encodeURIComponent(read('design/brand/icon.svg').trim()).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%22/g, "'"));
if (minify) html = html.replace(/\n\s*/g, '\n').replace(/>\n</g, '><');

const out = (process.argv.find(a => a.startsWith('--out=')) || '').slice(6);
const file = out ? resolve(out) : join(root, 'index.html');
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, html);

// ---------- the worker that keeps the page for playing offline ----------
// sw.js lies next to the page and carries its version: the browser compares the file byte by byte, so a release is a
// new worker, which downloads the page of its own version (the mark it looks for is <meta name="version">).
if (!html.includes(`<meta name="version" content="${version}">`)) throw new Error('the page does not say its version: src/sw.js would never take it');
let sw = read('src/sw.js').replace('/*VERSION*/', version);
if (sw.includes('/*VERSION*/')) throw new Error('src/sw.js: the version goes in one place');
if (esbuild) sw = (await esbuild.transform(sw, { minify: true, target, charset: 'utf8', legalComments: 'none' })).code.trim() + '\n';
writeFileSync(join(dirname(file), 'sw.js'), sw);
if (release) {
  writeFileSync(join(root, 'VERSION'), version + '\n');
  stampNotes(version);
}

const total = Buffer.byteLength(html);
console.log(`${out || 'index.html'}: ${kb(total)} (over the network with gzip ≈ ${kb(gzipSync(html, { level: 9 }).length)})`);
console.log(`  dictionaries: ${cells.length} cells, ${all.length} words; word languages: ${langs.join(', ')}`);
console.log(`  card language coverage: ${Object.entries(coverage).filter(([l]) => l !== 'ru' && l !== 'en').map(([l, c]) => `${l} ${Math.round(c * 100)}%${langs.includes(l) ? '' : ' (not offered)'}`).join(', ')}`);
console.log(`  dictionaries packed: ${kb(dictText)} of text → ${kb(dictPacked)}${cmCached ? ` (${cmCached} of ${cols.length} languages from build/zcache)` : ''}`);
console.log(`  rarity: ${RARE} bands of ${Math.min(...Array.from({ length: RARE }, (_, k) => rare.filter(v => v === k).length))}–${Math.max(...Array.from({ length: RARE }, (_, k) => rare.filter(v => v === k).length))} words, packed into ${(rareCodes.reduce((s, c) => s + c.length, 0) / 1024).toFixed(1)} KB`);
console.log(`  data: ${Object.entries(blocks).map(([l, b]) => `${l} ${kb(b.length)}`).join(', ')}`);
console.log(`  what is new: ${NOTES.map(e => `${e.v} (${e.text.en.length})`).join(', ')}, ${kb(Buffer.byteLength(notesHtml))} (with gzip ≈ ${(gzipSync(notesHtml, { level: 9 }).length / 1024).toFixed(1)} KB)`);
console.log(`  UI languages: ${Object.keys(TEXT).join(', ')}`);
console.log(`  code: ${kb(Buffer.byteLength(js))}, styles: ${kb(Buffer.byteLength(css))}${esbuild ? ' (minified)' : ''}; sw.js: ${Buffer.byteLength(sw)} bytes`);
if (problems.length) console.log('Dictionary problems: ' + problems.join(', '));
