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
const all = cells.flatMap(c => c.words);

// translations: dicts/tr/<lang>.tsv, "russian<TAB>translation"
const columns = { ru: all.map(w => w.ru), en: all.map(w => w.en) };
const trDir = join(root, 'dicts', 'tr');
if (existsSync(trDir)) {
  for (const f of readdirSync(trDir).filter(f => /^[a-z]+\.tsv$/.test(f)).sort()) {
    const lang = f.replace('.tsv', ''), map = new Map();
    for (const line of readFileSync(join(trDir, f), 'utf8').split('\n')) {
      const [ru, tr] = line.split('\t');
      if (ru && tr && tr.trim()) map.set(ru.trim(), tr.trim());
    }
    columns[lang] = all.map(w => map.get(w.ru) || '');
  }
}
// a word language is offered once at least 90% of the words have a translation
const coverage = Object.fromEntries(Object.entries(columns).map(([l, c]) => [l, c.filter(Boolean).length / Math.max(1, c.length)]));
const langs = Object.keys(columns).filter(l => coverage[l] >= 0.9);
const DICT_INDEX = { cells: cells.map(c => [c.id, c.words.length]), langs };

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
  .replaceAll('/*URL*/', URL);
if (minify) html = html.replace(/\n\s*/g, '\n').replace(/>\n</g, '><');

writeFileSync(join(root, 'index.html'), html);

const total = Buffer.byteLength(html);
console.log(`index.html: ${kb(total)} (over the network with gzip ≈ ${kb(gzipSync(html, { level: 9 }).length)})`);
console.log(`  dictionaries: ${cells.length} cells, ${all.length} words; word languages: ${langs.join(', ')}`);
const partial = Object.entries(coverage).filter(([l, c]) => c < 0.9).map(([l, c]) => `${l} ${Math.round(c * 100)}%`);
if (partial.length) console.log(`  not offered yet (translation coverage below 90%): ${partial.join(', ')}`);
console.log(`  data: ${Object.entries(blocks).map(([l, b]) => `${l} ${kb(b.length)}`).join(', ')}`);
console.log(`  UI languages: ${Object.keys(TEXT).join(', ')}`);
console.log(`  code: ${kb(Buffer.byteLength(js))}, styles: ${kb(Buffer.byteLength(css))}${esbuild ? ' (minified)' : ''}`);
if (problems.length) console.log('Dictionary problems: ' + problems.join(', '));
