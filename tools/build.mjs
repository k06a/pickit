#!/usr/bin/env node
// Builds the whole game into one compact index.html: template + styles + core + unpacker + texts + UI,
// plus compressed data blocks — UI texts of all languages and one dictionary column per word language.
// Run: node tools/build.mjs [--no-minify]
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, gzipSync } from 'node:zlib';
import { lintFile, checkEntry } from './lint-dict.mjs';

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
const pack = text => deflateRawSync(Buffer.from(text, 'utf8'), { level: 9, memLevel: 9 }).toString('base64');

let esbuild = null;
if (minify) {
  try { esbuild = await import('esbuild'); }
  catch (e) { console.log('esbuild is not installed (npm install), building without minification'); }
}

// ---------- dictionaries: cells in theme order, words sorted inside a cell ----------
const themes = JSON.parse(read('dicts/themes.json'));
const order = themes.themes.flatMap(t => t.ages.map(a => `${t.id}.${a}`));
const cells = [];
const problems = [];
for (const id of order) {
  const f = join(root, 'dicts', id + '.tsv');
  if (!existsSync(f)) continue;
  const r = lintFile(f);
  const ok = r.entries.filter(e => !checkEntry(e.ru, e.en, r.age).length);
  if (ok.length < r.entries.length) problems.push(`${id} (${r.entries.length - ok.length} invalid entries dropped)`);
  if (ok.length) cells.push({ id, words: ok.map(e => ({ ru: e.ru, en: e.en })).sort((a, b) => a.ru.localeCompare(b.ru, 'ru')) });
}
// concepts without a Russian word (dicts/more/<cell>.tsv, one English concept per line): played in the languages that
// have them; they follow the Russian words of their cell
const moreDir = join(root, 'dicts', 'more');
for (const id of order) {
  const f = join(moreDir, id + '.tsv');
  if (!existsSync(f)) continue;
  const have = new Set(cells.flatMap(c => c.words.map(w => w.en.toLowerCase())));
  const extra = readFileSync(f, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !have.has(l)).sort().map(en => ({ ru: '', en }));
  if (!extra.length) continue;
  let c = cells.find(x => x.id === id);
  if (!c) { c = { id, words: [] }; cells.push(c); }
  c.words.push(...extra);
}
cells.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
const all = cells.flatMap(c => c.words);

// translations: dicts/tr/<lang>.tsv (a missing word = not translated yet; "∅" = the language has no word for it), "russian<TAB>translation"
const columns = { ru: all.map(w => w.ru), en: all.map(w => w.en) };
const trDir = join(root, 'dicts', 'tr'), NONE = '∅';
if (existsSync(trDir)) {
  for (const f of readdirSync(trDir).filter(f => /^[a-z]+\.tsv$/.test(f)).sort()) {
    const lang = f.replace('.tsv', ''), map = new Map();
    for (const line of readFileSync(join(trDir, f), 'utf8').split('\n')) {
      const [ru, tr] = line.split('\t');
      if (ru && tr && tr.trim()) map.set(ru.trim(), tr.trim());
    }
    columns[lang] = all.map(w => { const v = map.get(w.ru) || ''; return v === NONE ? '' : v; }); // the game skips both
  }
}
// words of the concepts without Russian: dicts/more/tr/<lang>.tsv, "english<TAB>word"
if (existsSync(join(moreDir, 'tr'))) {
  for (const f of readdirSync(join(moreDir, 'tr')).filter(f => /^[a-z]+\.tsv$/.test(f))) {
    const lang = f.replace('.tsv', ''), map = new Map();
    for (const line of readFileSync(join(moreDir, 'tr', f), 'utf8').split('\n')) { const [en, w] = line.split('\t'); if (en && w && w.trim()) map.set(en.trim(), w.trim()); }
    const col = columns[lang] || (columns[lang] = all.map(() => ''));
    all.forEach((w, i) => { if (!w.ru && map.has(w.en)) col[i] = map.get(w.en); });
  }
}
// A card language is offered once it has enough words to play; the game only draws words that exist in every
// chosen card language, so languages can be finished gradually
const MIN_WORDS = 300;
const counts = Object.fromEntries(Object.entries(columns).map(([l, c]) => [l, c.filter(Boolean).length]));
const coverage = Object.fromEntries(Object.entries(counts).map(([l, n]) => [l, n / Math.max(1, all.length)]));
const langs = Object.keys(columns).filter(l => counts[l] >= MIN_WORDS);
const DICT_INDEX = { cells: cells.map(c => [c.id, c.words.length]), langs, counts: Object.fromEntries(langs.map(l => [l, counts[l]])) };

// ---------- UI texts of all languages ----------
const TEXT = {};
for (const f of readdirSync(join(root, 'src', 'i18n')).filter(f => f.endsWith('.json')).sort()) TEXT[f.replace('.json', '')] = JSON.parse(read('src/i18n/' + f));

// ---------- data blocks ----------
const blocks = { ui: pack(JSON.stringify(TEXT)) };
for (const l of langs) blocks[l] = pack(columns[l].join('\n'));
const dataHtml = Object.entries(blocks).map(([id, b]) => `<script type="application/octet-stream" id="dz-${id}">${b}</script>`).join('\n');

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
console.log(`  data: ${Object.entries(blocks).map(([l, b]) => `${l} ${kb(b.length)}`).join(', ')}`);
console.log(`  UI languages: ${Object.keys(TEXT).join(', ')}`);
console.log(`  code: ${kb(Buffer.byteLength(js))}, styles: ${kb(Buffer.byteLength(css))}${esbuild ? ' (minified)' : ''}`);
if (problems.length) console.log('Dictionary problems: ' + problems.join(', '));
