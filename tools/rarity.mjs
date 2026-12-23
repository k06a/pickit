#!/usr/bin/env node
// Counts the rarity of the concepts: the last column of dicts/<group>/<theme>/<age>.csv, a number from 0 (the most
// common words of a language: "time", "year") to 100 (no corpus knows the word).
//   node tools/rarity.mjs            fills the rows that have "?" there
//   node tools/rarity.mjs --all      counts every row again
//   node tools/rarity.mjs --show     writes nothing: prints what would change
// Needs python3 with wordfreq and its tokenizers (pip install "wordfreq[cjk]": Korean is cut into words by MeCab):
// tools/rarity.py asks it how often a word is met in texts.
//
// How the number is made (rarityScore below):
// 1. Every language that has a large word list in wordfreq says how often its word of the concept is met, as a Zipf
//    frequency (the logarithm of the count per billion words); a word the list does not know counts as the rarest
//    it has. A name of several words is met less often than wordfreq makes out of its words, which it counts one
//    by one: it is taken PHRASE lower («рабочий день» is not as common as «день»).
// 2. The languages are brought to the scale of English (SCALE): Russian and German count a word form by form and
//    compound by compound, so the same concept reads about 0.7 lower there.
// 3. The concept: the mean of the languages other than Russian, English counted twice, without the highest and the
//    lowest of them — a word that is also something else in one language ("bank", "spring") or has no short name
//    in another does not decide.
// 4. Russian, the language the dictionaries are written from, is half of the answer. Down it goes all the way:
//    «природоохрана» and «сиблинг» are rare words of a common concept. Up it is held (UP): «кефир» and «рубль» are
//    common where Russian is spoken, but «том», «пора», «смог» are common only because they are other words too.
// 5. 6.5 on that scale is 0, 1.0 is 100.
//
// A number that an editor set by hand is written in dicts/rarity-by-hand.csv too (cell,en,ru,rarity): such a row
// keeps its number, with "--all" as well. Without the entry the next "--all" counts the row again.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAll, writeAll, parseCsv, rarityOf, DICTS, NONE } from './dict-store.mjs';

// The numbers set by hand: Map "<cell>\t<en>" → { ru, rarity }. What the corpora get wrong and an editor knows
// better: a household word that is rarely written («прищепка»), a word that is common as something else («хаус»).
export const BY_HAND = join(DICTS, 'rarity-by-hand.csv');
export function byHand(file = BY_HAND) {
  const out = new Map();
  if (!existsSync(file)) return out;
  const [head, ...rows] = parseCsv(readFileSync(file, 'utf8'));
  if (!head || head.join() !== 'cell,en,ru,rarity') throw new Error(`${file}: the header is "cell,en,ru,rarity"`);
  for (const [cell, en, ru, n] of rows) {
    if (rarityOf(n) === undefined) throw new Error(`${file}: the rarity of "${en}" (${cell}) is a whole number from 0 to 100`);
    if (out.has(cell + '\t' + en)) throw new Error(`${file}: "${en}" (${cell}) is there twice`);
    out.set(cell + '\t' + en, { ru, rarity: rarityOf(n) });
  }
  return out;
}

// the languages that are asked, with the middle and the spread (the quartiles) of their words of the dictionaries
// of 0.1.24: kept as numbers, so that a new word does not move the rarity of the old ones
export const SCALE = {
  en: [3.47, 1.37], ru: [2.80, 1.20], es: [3.36, 1.42], fr: [3.46, 1.38], pt: [3.40, 1.46], it: [3.35, 1.37],
  de: [2.99, 1.35], uk: [2.68, 1.64], ar: [3.57, 1.24], zh: [3.32, 1.42], ja: [3.38, 1.28],
  tr: [3.10, 1.40], id: [3.35, 1.38], ko: [3.12, 1.35], pl: [2.85, 1.32],
};
const FLOOR = 1; // the rarest a list holds; what it does not know is no more common than that
const UP = 0.75; // how far Russian may raise a concept above what the other languages say
const PHRASE = 0.4; // how much rarer a name of several words is than its words say
const onEnglish = (lang, z) => SCALE.en[0] + (Math.max(FLOOR, z) - SCALE[lang][0]) * SCALE.en.slice(1)[0] / SCALE[lang][1];

// the Zipf frequency of a word as it is counted: what wordfreq says, less for a name of several words
export const zipfOf = (word, z) => (/[\s-]/.test(word.trim()) ? z - PHRASE : z);

// zipf: { <language>: the Zipf frequency of the word of the concept in that language }, only the languages that
// have a word and an answer. The rarity, or undefined when nothing is known.
export function rarityScore(zipf, age) {
  const others = Object.keys(zipf).filter(l => l !== 'ru' && SCALE[l]).map(l => ({ v: onEnglish(l, zipf[l]), w: l === 'en' ? 2 : 1 })).sort((a, b) => a.v - b.v);
  const kept = others.length >= 5 ? others.slice(1, -1) : others;
  const ru = zipf.ru === undefined ? undefined : onEnglish('ru', zipf.ru);
  let score;
  if (kept.length) {
    const concept = kept.reduce((s, x) => s + x.v * x.w, 0) / kept.reduce((s, x) => s + x.w, 0);
    score = ru === undefined ? concept : concept + Math.min(UP, (ru - concept) / 2);
  } else score = ru;
  if (score === undefined) return undefined;
  const raw = Math.min(100, Math.max(0, Math.round((6.5 - score) / 5.5 * 100)));
  // household 7+ words known in corpora should not be pushed into the excluded "exotic" decile (>=75) by written-text bias
  if (age === 7 && Object.values(zipf).filter(z => z > FLOOR).length >= 2) return Math.min(74, raw);
  return raw;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const all = process.argv.includes('--all'), show = process.argv.includes('--show');
  const cells = readAll(), todo = [], hand = byHand(), met = new Set();
  for (const [id, rows] of cells) for (const r of rows) {
    const h = hand.get(id + '\t' + r.en);
    if (h) met.add(id + '\t' + r.en);
    if (all || r.rarity === undefined || (h && h.rarity !== r.rarity)) todo.push({ id, r, h });
  }
  const word = (r, l) => (l === 'en' ? r.en : l === 'ru' ? r.ru : r.t[l] && r.t[l] !== NONE ? r.t[l] : '');
  const ask = Object.fromEntries(Object.keys(SCALE).map(l => [l, [...new Set(todo.map(x => word(x.r, l)).filter(Boolean))]]));
  let got = {};
  if (todo.length) {
    const py = spawnSync('python3', [join(dirname(fileURLToPath(import.meta.url)), 'rarity.py')], { input: JSON.stringify(ask), encoding: 'utf8', maxBuffer: 1 << 28 });
    if (py.status !== 0) { console.error(py.stderr || String(py.error)); console.error('python3 with wordfreq and its tokenizers is needed: pip install "wordfreq[cjk]"'); process.exit(1); }
    got = JSON.parse(py.stdout);
  }
  const known = Object.fromEntries(Object.keys(SCALE).map(l => [l, new Map(ask[l].map((w, i) => [w, got[l][i]]))]));
  let changed = 0, unknown = 0;
  for (const { id, r, h } of todo) {
    const zipf = {};
    for (const l of Object.keys(SCALE)) { const w = word(r, l), z = w ? known[l].get(w) : null; if (z !== null && z !== undefined) zipf[l] = zipfOf(w, z); }
    const n = h ? h.rarity : rarityScore(zipf, +id.split('.')[1]);
    if (n === undefined) { unknown++; continue; }
    if (n !== r.rarity) { changed++; if (show) console.log(`${id}\t${r.ru || r.en}\t${r.rarity === undefined ? '?' : r.rarity} → ${n}`); r.rarity = n; }
  }
  if (!show) writeAll(cells);
  console.log(`${todo.length} concepts asked, ${changed} ${show ? 'would change' : 'changed'}${unknown ? `, ${unknown} unknown to every list` : ''}${hand.size ? `, ${met.size} keep the number set by hand` : ''}`);
  const lost = [...hand.keys()].filter(k => !met.has(k));
  if (lost.length) { console.error(`dicts/rarity-by-hand.csv names rows that are not in the dictionaries:\n${lost.map(k => '  ' + k.replace('\t', ', ')).join('\n')}`); process.exitCode = 1; }
}
