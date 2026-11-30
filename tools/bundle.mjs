// Reads a built index.html back the way the game does: finds the data blocks and the two indexes the code carries
// (DICT_INDEX and UI) and unpacks every language and the rarity of the words with src/pack.js. For the checks of the build: test/bundle.test.mjs
// compares what comes out with dicts/ and src/i18n/, the "unpack" part of tools/e2e.mjs with what the page itself
// unpacks in a browser.
import { base64ToBytes, cmModel, cmColumn, cmSplit, uiTexts, rareModel, rareLevels } from '../src/pack.js';

// the object literal of the code that starts at "at": JSON in a build without minification, bare keys in a minified one
function literal(code, at) {
  let depth = 0, q = '';
  for (let i = at; i < code.length; i++) {
    const c = code[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; }
    else if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && !--depth) return new Function('return ' + code.slice(at, i + 1))();
  }
  throw new Error('an object of the code has no end');
}

// { index: DICT_INDEX, ui: UI, blocks: id → base64 as it is in the page (ui, t-<theme>…, in the order of the page),
//   themes: [{ id, n, cells: [[id, n]] }] as the game counts them, whole: the page has its end mark after the blocks,
//   wasm: the WebAssembly unpacker the code carries (bytes; null when it has none) }
// The words and the texts are unpacked by whatever src/pack.js has been told to use: JavaScript, or WebAssembly
// after cmWasmUse(bundle.wasm).
export function readBundle(html) {
  const blocks = new Map();
  for (const m of html.matchAll(/<script type="application\/octet-stream" id="dz-([^"]+)">([^<]*)<\/script>/g)) {
    if (blocks.has(m[1])) throw new Error(`two blocks dz-${m[1]} in the page`);
    blocks.set(m[1], m[2].trim());
  }
  const find = (re, what) => {
    const all = [...html.matchAll(re)];
    if (all.length !== 1) throw new Error(`the page has ${all.length} ${what}, not one`);
    return literal(html, all[0].index);
  };
  const index = find(/\{"?cells"?:\[\[/g, 'indexes of the dictionaries');
  const ui = find(/\{"?langs"?:\["en"/g, 'indexes of the UI texts');
  const themes = [], byId = new Map();
  for (const [id, n] of index.cells) {
    const tid = id.split('.')[0];
    let th = byId.get(tid);
    if (!th) { th = { id: tid, n: 0, cells: [] }; byId.set(tid, th); themes.push(th); }
    th.cells.push([id, n]);
    th.n += n;
  }
  const end = html.indexOf('<i id="dz-end" hidden></i>');
  const wasm = /"(AGFzbQEAAAA[A-Za-z0-9+/]*=*)"/.exec(html); // "\0asm" and the version 1, in base64
  return { index, ui, blocks, themes, whole: end > html.lastIndexOf('<script type="application/octet-stream"'), wasm: wasm && base64ToBytes(wasm[1]) };
}

// The words of the languages asked for (all of them by default): { <language>: [the words of a theme, …] }, themes
// in the order of the page. A language is unpacked as in the game: after the languages it leans on, one model from
// the first theme to the last. Throws on a block that is damaged: not UTF-8, or not a line per word.
// the packed columns of every theme: one per language of the index, then the rarity when the page has it
function themeCodes(bundle) {
  const { cols, rare } = bundle.index;
  return bundle.themes.map(th => {
    const b = bundle.blocks.get('t-' + th.id);
    if (b === undefined) throw new Error(`the page has no block of the theme ${th.id}`);
    return cmSplit(base64ToBytes(b), cols.length + (rare ? 1 : 0));
  });
}
export function unpackWords(bundle, langs = bundle.index.cols) {
  const { cols, lean = {} } = bundle.index, { themes } = bundle;
  const codes = themeCodes(bundle);
  const bytes = {}, words = {};
  const unpack = l => {
    if (bytes[l]) return;
    const at = cols.indexOf(l), par = lean[l] || [];
    if (at < 0) throw new Error(`the page has no words of the language ${l}`);
    par.forEach(unpack);
    const m = cmModel(par.length);
    bytes[l] = themes.map((th, i) => cmColumn(m, th.n, par.map(p => bytes[p][i]), null, codes[i][at]));
    words[l] = bytes[l].map((b, i) => {
      const lines = new TextDecoder('utf-8', { fatal: true }).decode(b).split('\n');
      if (lines.length !== themes[i].n + 1 || lines.pop() !== '') throw new Error(`${l} in ${themes[i].id}: not a line per word`);
      return lines;
    });
  };
  langs.forEach(unpack);
  return Object.fromEntries(langs.map(l => [l, words[l]]));
}

// The rarity band of every word, theme by theme in the order of the page: [Uint8Array of a theme, …], a band is
// 0 … index.rare − 1. Unpacked as in the game: one model from the first theme to the last. Throws on a damaged block.
export function unpackRarity(bundle) {
  const { cols, rare } = bundle.index;
  if (!rare) throw new Error('the page has no rarity of the words');
  const codes = themeCodes(bundle), m = rareModel();
  return bundle.themes.map((th, i) => rareLevels(cmColumn(m, th.n, [], null, codes[i][cols.length]), th.n, rare));
}

// The UI texts of every language: { <language>: { <key>: text } }
export function unpackTexts(bundle) {
  const { langs, keys } = bundle.ui, b = bundle.blocks.get('ui');
  if (b === undefined) throw new Error('the page has no block of the UI texts');
  const texts = uiTexts(cmSplit(base64ToBytes(b), langs.length), langs, keys);
  return Object.fromEntries(langs.map(l => [l, texts[l]]));
}
