#!/usr/bin/env node
// Builds the whole game into a single compact index.html:
// template + styles + core + unpacker + texts + UI + compressed dictionaries.
// Usage: node tools/build.mjs [--no-minify]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, gzipSync, constants } from 'node:zlib';
import { lintFile, checkEntry } from './lint-dict.mjs';
import { packDicts } from '../src/pack.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(root, p), 'utf8');
const URL = 'https://k06a.github.io/pickit/';
const minify = !process.argv.includes('--no-minify');

let esbuild = null;
if (minify) {
  try { esbuild = await import('esbuild'); }
  catch (e) { console.log('esbuild is not installed (npm install), building without minification'); }
}

// ---------- dictionaries ----------
const themes = JSON.parse(read('dicts/themes.json'));
const cells = {};
const skipped = [];
for (const f of readdirSync(join(root, 'dicts')).filter(f => /^[a-z]+\.(6|8|12|16)\.tsv$/.test(f)).sort()) {
  const r = lintFile(join(root, 'dicts', f));
  const ok = r.entries.filter(e => !checkEntry(e.ru, e.en, r.age).length);
  if (ok.length < r.entries.length) skipped.push(`${f} (${r.entries.length - ok.length} invalid entries dropped)`);
  if (ok.length) cells[f.replace(/\.tsv$/, '')] = ok.map(e => ({ ru: e.ru, en: e.en }));
}
const packed = Buffer.from(packDicts(cells), 'utf8');
const deflated = deflateRawSync(packed, { level: 9, memLevel: 9, strategy: constants.Z_DEFAULT_STRATEGY });
const dictB64 = deflated.toString('base64');
const words = Object.values(cells).reduce((n, c) => n + c.length, 0);

// ---------- styles: all sizes in rem so the whole UI scales with one number ----------
// (@media conditions keep px: rem there is always 16px)
let css = read('src/style.css').replace(/@media[^{]+\{|(-?\d*\.?\d+)px/g, (m, n) => (n === undefined ? m : +(n / 16).toFixed(4) + 'rem'));

// ---------- code ----------
const strip = s => s.replace(/^export /gm, '');
let js = [
  '(function () {',
  "'use strict';",
  `const THEMES = ${JSON.stringify(themes)};`,
  strip(read('src/pack.js')),
  "const DICTS = unpackDicts(new TextDecoder().decode(inflateRaw(base64ToBytes(document.getElementById('dz').textContent.trim()))));",
  strip(read('src/core.js')),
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
  .replace('/*DICT*/', () => dictB64)
  .replaceAll('/*URL*/', URL);
if (minify) html = html.replace(/\n\s*/g, '\n').replace(/>\n</g, '><');

writeFileSync(join(root, 'index.html'), html);

const kb = n => (n / 1024).toFixed(0) + ' KB';
const total = Buffer.byteLength(html);
console.log(`index.html: ${kb(total)} (over the network with gzip ≈ ${kb(gzipSync(html, { level: 9 }).length)})`);
console.log(`  dictionaries: ${Object.keys(cells).length} cells, ${words} words, ${kb(packed.length)} of text → ${kb(dictB64.length)} in the file`);
console.log(`  code: ${kb(Buffer.byteLength(js))}, styles: ${kb(Buffer.byteLength(css))}${esbuild ? ' (minified)' : ''}`);
if (skipped.length) console.log('Dictionary problems: ' + skipped.join(', '));
