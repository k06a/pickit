#!/usr/bin/env node
// Translating the dictionaries by agreement. The AI steps run as agents in a workflow; this script does the
// deterministic part. Every chunk of words is translated twice, independently (passes a and b). Translations that
// agree are final. The rest get a third independent translation (pass c): if it agrees with a or b, that one is
// final; if all three differ, an editor picks (judged). Everything is kept in files, so a stopped run continues.
//
//   split-new [--size N]   adds chunks for the Russian words of dicts/ that are in no chunk yet (existing chunks stay)
//   split [--size N]       the Russian words of dicts/ → build/dict/vote/in/NN.tsv "russian<TAB>english<TAB>theme.age";
//                          prints {"chunks": [{id, n}]}
//   compare NN lang...     a/<lang>.NN.tsv + b/<lang>.NN.tsv → final/<lang>.NN.tsv, retry/<lang>.NN.tsv (like in/)
//   decide NN lang...      c/<lang>.NN.tsv → final; three different → judge/<lang>.NN.tsv "ru en cell a b c"
//   settle NN lang...      judged/<lang>.NN.tsv "russian<TAB>translation" → final
//   assemble [lang...]     final/* → the language columns of dicts/<group>/<theme>/<age>.csv (every language, or the given ones)
//   status                 per language: final / total words, and what is still pending
// Translation files: "russian<TAB>translation", one line per word of the chunk.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAll, writeAll, ruWords, cellIds } from './dict-store.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const V = join(ROOT, 'build', 'dict', 'vote');
const D = name => join(V, name);
const lines = p => (existsSync(p) ? readFileSync(p, 'utf8').split('\n').map(l => l.replace(/\r$/, '')).filter(l => l.trim()) : []);
const write = (p, rows) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, rows.length ? rows.join('\n') + '\n' : ''); };

// The script a translation must be written in (a word in Latin letters for Hindi is a wrong answer)
export const SCRIPT = {
  zh: /\p{Script=Han}/u, yue: /\p{Script=Han}/u, ja: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, ko: /\p{Script=Hangul}/u,
  hi: /\p{Script=Devanagari}/u, mr: /\p{Script=Devanagari}/u, gu: /\p{Script=Gujarati}/u, bn: /\p{Script=Bengali}/u, or: /\p{Script=Oriya}/u,
  ta: /\p{Script=Tamil}/u, ml: /\p{Script=Malayalam}/u, te: /\p{Script=Telugu}/u, kn: /\p{Script=Kannada}/u, pa: /\p{Script=Gurmukhi}/u,
  th: /\p{Script=Thai}/u, km: /\p{Script=Khmer}/u, my: /\p{Script=Myanmar}/u, am: /\p{Script=Ethiopic}/u,
  ar: /\p{Script=Arabic}/u, fa: /\p{Script=Arabic}/u, ur: /\p{Script=Arabic}/u, ps: /\p{Script=Arabic}/u,
  uk: /\p{Script=Cyrillic}/u, be: /\p{Script=Cyrillic}/u,
};
export const LANGS = ['es', 'fr', 'pt', 'it', 'de', 'uk', 'be', 'tr', 'id', 'fil', 'zh', 'ja', 'ko', 'vi', 'th', 'ar', 'fa', 'ur', 'sw', 'bn', 'hi', 'mr', 'pa', 'ta', 'te', 'yue', 'ha', 'gu', 'yo', 'kn', 'pl', 'ml', 'uz', 'am', 'my', 'ps', 'om', 'or', 'ms', 'ig', 'nl', 'ku', 'ro', 'az', 'km'];

// "-" = the language has no word for this (the game skips it, the translation counts as done); "∅" meant the same
// in earlier translation files and is still read
export const NONE = '-';
const isNone = v => v === NONE || v === '∅';
// A usable translation: one short line, the right script, no markup — or "-"
export function valid(lang, s) {
  const v = String(s || '').trim();
  if (isNone(v)) return true;
  if (!v || v.length > 40 || /[\t\n<>{}|]/.test(v)) return false;
  const re = SCRIPT[lang] || /\p{Script=Latin}/u;
  return re.test(v);
}
// Two translations agree when they are the same word: case, spacing, Arabic vowel marks and invisible joiners aside
export const norm = s => (isNone(String(s || '').trim()) ? NONE : String(s || '')).normalize('NFC').trim().toLocaleLowerCase()
  .replace(/[ً-ٰٟ‌‍‎‏]/g, '').replace(/\s+/g, ' ').replace(/[.!?;:,]+$/, '');

const tsvMap = p => new Map(lines(p).map(l => l.split('\t')).filter(r => r.length >= 2).map(r => [r[0].trim(), r[1].trim()]));
const chunkWords = id => lines(D(`in/${id}.tsv`)).map(l => l.split('\t'));

function split(size) {
  rmSync(D('in'), { recursive: true, force: true });
  const all = [];
  for (const [id, ru, en] of ruRows()) all.push(`${ru}\t${en}\t${id}`);
  const chunks = [];
  for (let i = 0; i * size < all.length; i++) {
    const id = String(i + 1).padStart(2, '0'), part = all.slice(i * size, (i + 1) * size);
    write(D(`in/${id}.tsv`), part);
    chunks.push({ id, n: part.length });
  }
  console.log(JSON.stringify({ words: all.length, chunks }));
}

function splitNew(size) {
  const have = new Set(), ids = [];
  for (const f of (existsSync(D('in')) ? readdirSync(D('in')) : []).filter(f => /^\d+\.tsv$/.test(f))) {
    ids.push(+f.slice(0, -4));
    for (const [ru] of chunkWords(f.slice(0, -4))) have.add(ru);
  }
  const fresh = [];
  for (const [id, ru, en] of ruRows()) if (!have.has(ru)) fresh.push(`${ru}\t${en}\t${id}`);
  let next = Math.max(0, ...ids) + 1;
  const chunks = [];
  for (let i = 0; i < fresh.length; i += size) {
    const id = String(next++).padStart(2, '0'), part = fresh.slice(i, i + size);
    write(D(`in/${id}.tsv`), part);
    chunks.push({ id, n: part.length });
  }
  console.log(JSON.stringify({ words: fresh.length, chunks }));
}

function compare(id, langs) {
  const words = chunkWords(id), out = {};
  for (const lang of langs) {
    const a = tsvMap(D(`a/${lang}.${id}.tsv`)), b = tsvMap(D(`b/${lang}.${id}.tsv`));
    const final = [], retry = [];
    for (const [ru, en, cell] of words) {
      const x = a.get(ru), y = b.get(ru);
      if (valid(lang, x) && valid(lang, y) && norm(x) === norm(y)) final.push(`${ru}\t${x}`);
      else retry.push(`${ru}\t${en}\t${cell}`);
    }
    write(D(`final/${lang}.${id}.tsv`), final);
    write(D(`retry/${lang}.${id}.tsv`), retry);
    out[lang] = { agreed: final.length, retry: retry.length };
  }
  console.log(JSON.stringify(out));
}

function decide(id, langs) {
  const out = {};
  for (const lang of langs) {
    const a = tsvMap(D(`a/${lang}.${id}.tsv`)), b = tsvMap(D(`b/${lang}.${id}.tsv`)), c = tsvMap(D(`c/${lang}.${id}.tsv`));
    const final = lines(D(`final/${lang}.${id}.tsv`)), judge = [];
    let won = 0;
    for (const [ru, en, cell] of lines(D(`retry/${lang}.${id}.tsv`)).map(l => l.split('\t'))) {
      const cand = [a.get(ru), b.get(ru), c.get(ru)].filter(v => valid(lang, v));
      const votes = new Map();
      for (const v of cand) votes.set(norm(v), (votes.get(norm(v)) || []).concat(v));
      const best = [...votes.values()].sort((p, q) => q.length - p.length)[0];
      if (best && best.length >= 2) { final.push(`${ru}\t${best[0]}`); won++; }
      else judge.push([ru, en, cell, a.get(ru) || '(nothing)', b.get(ru) || '(nothing)', c.get(ru) || '(nothing)'].join('\t'));
    }
    write(D(`final/${lang}.${id}.tsv`), final);
    write(D(`judge/${lang}.${id}.tsv`), judge);
    out[lang] = { majority: won, judge: judge.length };
  }
  console.log(JSON.stringify(out));
}

function settle(id, langs) {
  const out = {};
  for (const lang of langs) {
    const judged = tsvMap(D(`judged/${lang}.${id}.tsv`)), final = lines(D(`final/${lang}.${id}.tsv`));
    const have = new Set(final.map(l => l.split('\t')[0]));
    let added = 0, bad = 0;
    for (const [ru] of lines(D(`judge/${lang}.${id}.tsv`)).map(l => l.split('\t'))) {
      const v = judged.get(ru);
      if (have.has(ru)) continue;
      if (valid(lang, v)) { final.push(`${ru}\t${v}`); have.add(ru); added++; } else bad++;
    }
    write(D(`final/${lang}.${id}.tsv`), final);
    out[lang] = { judged: added, unusable: bad };
  }
  console.log(JSON.stringify(out));
}

const words = () => ruWords();
// [cell, russian, english] of every Russian word, cells in the order of themes.json, words by the Russian alphabet
function ruRows() {
  const cells = readAll(), out = [];
  for (const id of cellIds()) for (const r of (cells.get(id) || []).filter(r => r.ru).sort((x, y) => x.ru.localeCompare(y.ru, 'ru'))) out.push([id, r.ru, r.en]);
  return out;
}

// The settled translations go into the dictionaries: the column of the language, in the rows of the Russian word.
// Only empty cells are filled: what is already in the dictionaries was put there by an editor, or checked by one
function assemble(only) {
  const cells = readAll(), known = ruWords(cells);
  for (const lang of only && only.length ? only : LANGS) {
    const map = new Map();
    for (const f of (existsSync(D('final')) ? readdirSync(D('final')) : []).filter(f => f.startsWith(lang + '.')).sort()) {
      for (const [ru, v] of tsvMap(D(`final/${f}`))) if (known.has(ru) && valid(lang, v)) map.set(ru, v);
    }
    for (const rows of cells.values()) for (const r of rows) if (r.ru && !r.t[lang] && map.has(r.ru)) r.t[lang] = isNone(map.get(r.ru)) ? NONE : map.get(r.ru);
  }
  writeAll(cells);
  status();
}

function status() {
  const known = words(), rows = [];
  const count = (dir, lang) => (existsSync(D(dir)) ? readdirSync(D(dir)).filter(f => f.startsWith(lang + '.')).reduce((n, f) => n + lines(D(`${dir}/${f}`)).length, 0) : 0);
  for (const lang of LANGS) {
    const fin = new Set();
    if (existsSync(D('final'))) for (const f of readdirSync(D('final')).filter(f => f.startsWith(lang + '.'))) for (const [ru] of tsvMap(D(`final/${f}`))) if (known.has(ru)) fin.add(ru);
    rows.push({ lang, final: fin.size, total: known.size, pct: Math.round(fin.size / Math.max(1, known.size) * 100), a: count('a', lang), b: count('b', lang), judge: count('judge', lang) });
  }
  console.log(rows.map(r => `${r.lang}: ${r.final}/${r.total} (${r.pct}%)  pass a ${r.a}, pass b ${r.b}, to judge ${r.judge}`).join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2);
  const opt = (flag, def) => { const i = args.indexOf(flag); return i >= 0 ? +args[i + 1] || def : def; };
  const id = args[0], langs = args.slice(1);
  if (cmd === 'split') split(opt('--size', 400));
  else if (cmd === 'split-new') splitNew(opt('--size', 400));
  else if (cmd === 'compare' && id && langs.length) compare(id, langs);
  else if (cmd === 'decide' && id && langs.length) decide(id, langs);
  else if (cmd === 'settle' && id && langs.length) settle(id, langs);
  else if (cmd === 'assemble') assemble(args);
  else if (cmd === 'status') status();
  else { console.log('usage: node tools/dict-vote.mjs split|split-new [--size N] | compare|decide|settle NN lang... | assemble [lang...] | status'); process.exit(2); }
}
