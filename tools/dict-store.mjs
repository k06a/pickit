// The dictionaries on disk: dicts/<group>/<theme>/<age>.csv, one concept per row and one column per language.
//   header: en,ru,es,fr,…   (COLUMNS below; a new language is a new column)
//   a cell holds the word, "-" (the language has no word for the concept: final) or "?" (not translated yet)
// en is always filled and names the concept; ru is "?" for a concept that has no Russian word yet, "-" when Russian
// has no short name for it.
// The last column, "rarity", is a number of the concept and not a word: 0 (the most common words of a language) to
// 100 (no corpus knows it), from how often the word is met in texts (tools/rarity.mjs); "?" until it is counted.
// In memory a row is { en, ru, t: { <lang>: word | '-' }, rarity }: a language is absent when not translated; ru is
// '' when there is no Russian word, with ruNone: true when that is final ("-"); rarity is absent when not counted.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DICTS = join(ROOT, 'dicts');
export const NONE = '-', TODO = '?';
const OLD_NONE = '∅'; // how "no word" was written before; still read
export const LANGS = ['es', 'fr', 'pt', 'it', 'de', 'uk', 'be', 'tr', 'id', 'fil', 'zh', 'ja', 'ko', 'vi', 'th', 'ar', 'fa', 'ur', 'sw', 'bn', 'hi', 'mr', 'pa', 'ta', 'te', 'yue', 'ha', 'gu', 'yo', 'kn', 'pl', 'ml', 'uz', 'am', 'my', 'ps', 'om', 'or', 'ms', 'ig', 'nl', 'ku', 'ro', 'az', 'km'];
export const COLUMNS = ['en', 'ru', ...LANGS];
export const RARITY = 'rarity'; // the column after the languages
export const HEADER = [...COLUMNS, RARITY];
// what the rarity column of a row may hold: a whole number from 0 to 100
export const rarityOf = v => (/^(?:\d|[1-9]\d|100)$/.test(v) ? +v : undefined);
export const META = JSON.parse(readFileSync(join(DICTS, 'themes.json'), 'utf8'));
const THEME = new Map(META.themes.map(t => [t.id, t]));

// "animals.7" → dicts/world/animals/7.csv
export function cellFile(id) {
  const [theme, age] = String(id).split('.');
  const t = THEME.get(theme);
  if (!t) throw new Error(`unknown theme in the cell "${id}"`);
  return join(DICTS, t.group, theme, age + '.csv');
}
// every cell a theme may have, in the order of themes.json
export const cellIds = () => META.themes.flatMap(t => t.ages.map(a => `${t.id}.${a}`));

// ---------- rarity ----------
// The rarity of every row of a cell: its own number, or the middle one of the cell where it is not counted yet
// (a new word is taken to be as rare as its neighbours until tools/rarity.mjs has counted it)
export function cellRarity(rows) {
  const known = rows.map(r => r.rarity).filter(v => v !== undefined).sort((a, b) => a - b);
  const mid = known.length ? known[known.length >> 1] : 50;
  return rows.map(r => (r.rarity === undefined ? mid : r.rarity));
}
// The bands of rarity of a page: its concepts cut into `count` bands of about the same size, the most common
// first. Concepts of one rarity stay together, so a band is a range of the number. The answer is where every band
// after the first one starts; rarityLevel says which band a rarity falls into, 0 … count − 1.
export function rarityCuts(values, count) {
  const s = values.slice().sort((a, b) => a - b);
  return Array.from({ length: count - 1 }, (_, i) => s[Math.floor((i + 1) * s.length / count)]);
}
export const rarityLevel = (cuts, v) => { let n = 0; while (n < cuts.length && v >= cuts[n]) n++; return n; };

// ---------- CSV ----------
const quote = v => (/[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
export function parseCsv(text) {
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim() !== ''));
}
export const formatCsv = rows => rows.map(r => r.map(v => quote(String(v))).join(',')).join('\n') + '\n';

// ---------- cells ----------
export function readCell(id) {
  const f = cellFile(id);
  if (!existsSync(f)) return [];
  const [head, ...body] = parseCsv(readFileSync(f, 'utf8'));
  if (!head || head[0] !== 'en' || head[1] !== 'ru') throw new Error(`${f}: the header must start with "en,ru"`);
  return body.map(r => {
    const row = { en: (r[0] || '').trim(), ru: (r[1] || '').trim(), t: {} };
    if (row.ru === TODO) row.ru = '';
    if (row.ru === NONE || row.ru === OLD_NONE) { row.ru = ''; row.ruNone = true; }
    for (let i = 2; i < head.length; i++) {
      const v = (r[i] || '').trim();
      if (head[i] === RARITY) { const n = rarityOf(v); if (n !== undefined) row.rarity = n; }
      else if (v && v !== TODO) row.t[head[i]] = v === OLD_NONE ? NONE : v;
    }
    return row;
  }).filter(r => r.en);
}
const byEn = (a, b) => a.en.localeCompare(b.en, 'en') || a.ru.localeCompare(b.ru, 'ru');
export function writeCell(id, rows) {
  const f = cellFile(id);
  if (!rows.length) { if (existsSync(f)) rmSync(f); return; }
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, formatCsv([HEADER, ...rows.slice().sort(byEn).map(r => [r.en, r.ru || (r.ruNone ? NONE : TODO), ...LANGS.map(l => r.t[l] || TODO), r.rarity === undefined ? TODO : r.rarity])]));
}
// all cells that have a file: Map "theme.age" → rows
export function readAll() {
  const cells = new Map();
  for (const id of cellIds()) { const rows = readCell(id); if (rows.length) cells.set(id, rows); }
  return cells;
}
export function writeAll(cells) {
  for (const id of cellIds()) writeCell(id, cells.get(id) || []);
}
// the CSV files that exist, for tools that only need the paths
export function cellFiles() {
  return cellIds().map(id => ({ id, file: cellFile(id) })).filter(c => existsSync(c.file));
}

// ---------- the Russian side: what the generation and review pipeline works with ----------
// Map "theme.age" → [[ru, en]] of the rows that have a Russian word
export function ruCells(cells = readAll()) {
  const out = new Map();
  for (const [id, rows] of cells) { const r = rows.filter(x => x.ru).map(x => [x.ru, x.en]); if (r.length) out.set(id, r); }
  return out;
}
// Replaces the Russian rows of every cell with the given ones (a cell that is not in the map loses its Russian rows).
// Translations and the rarity follow the Russian word wherever it moves (the rarity only while its English stays the
// same: another English is another concept); concepts without Russian stay, unless their English now belongs to a
// Russian row of the same cell, which then takes over their translations.
export function replaceRuCells(next, cells = readAll()) {
  const tr = new Map(), rare = new Map();
  for (const rows of cells.values()) for (const r of rows) if (r.ru) { tr.set(r.ru, Object.assign(tr.get(r.ru) || {}, r.t)); if (r.rarity !== undefined) rare.set(r.ru + '\0' + r.en, r.rarity); }
  const out = new Map();
  for (const id of new Set([...cells.keys(), ...next.keys()])) {
    const concepts = (cells.get(id) || []).filter(r => !r.ru);
    const rows = (next.get(id) || []).map(([ru, en]) => ({ en, ru, t: Object.assign({}, tr.get(ru)), rarity: rare.get(ru + '\0' + en) }));
    const en = new Map(rows.map(r => [r.en.toLowerCase(), r]));
    for (const c of concepts) {
      const r = en.get(c.en.toLowerCase());
      if (r) r.t = Object.assign({}, c.t, r.t); else rows.push(c);
    }
    if (rows.length) out.set(id, rows);
  }
  writeAll(out);
  return out;
}
// every Russian word of the dictionaries
export function ruWords(cells = readAll()) {
  const set = new Set();
  for (const rows of cells.values()) for (const r of rows) if (r.ru) set.add(r.ru);
  return set;
}
export const ls = d => (existsSync(d) ? readdirSync(d) : []);
