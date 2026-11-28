#!/usr/bin/env node
// Imports an open-lexicon word archive (all_words.csv: language,status,topic,age,word,english,group,sources,
// confidence — like hat_dictionaries.zip) without any AI, and writes a report for tools/progress.mjs:
//   1. Russian words → build/dict/gen/<theme>.<age>.z.tsv candidates (then: dict-pipeline merge && append)
//      confidence ≥ 2, no country names, our one-word format, not in dicts/rejected.txt; the archive topics are
//      mapped to ours (its animals go to Animals); 7+/10+ words that are not among the 50,000 most frequent spoken
//      forms move to 13+
//   2. its translations as one more vote → build/dict/vote/final/<lang>.zz.tsv: where it agrees with one of our two
//      independent translations that one is final; words we have not translated yet take its 3-source entries
//   node tools/import-archive.mjs <path/to/all_words.csv>
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { norm, valid, LANGS } from './dict-vote.mjs';
import { readAll, writeAll, META } from './dict-store.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const B = join(ROOT, 'build', 'dict'), V = join(B, 'vote');
const key = s => String(s || '').trim().toLowerCase().replace(/ё/g, 'е');
const lines = p => (existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter(l => l.trim()) : []);
const MAP = { nature: 'nature', food: 'food', body: 'body', space: 'space', home: 'home', family: 'family', feelings: 'feelings', fairytales: 'fairy', sport: 'sport', adventure: 'adventure', city: 'city', arts: 'art', jobs: 'jobs', money: 'money', history: 'history', tech: 'tech', systems: 'systems', thinking: 'mind', materials: 'home', clothes: 'clothes', tools: 'home', transport: 'city', farm: 'nature', construction: 'home', people: 'family', geography: 'earth', health: 'body', holidays: 'family', character: 'values', games: 'games', travel: 'city', law: 'law', business: 'money', school: 'school', math: 'math', science: 'science', language: 'language', time: 'space' };
const ANIMAL = new Set(['animal', 'bird', 'fish', 'insect', 'mammal', 'reptile', 'amphibian']);

// a small CSV reader: quoted fields may hold commas
function* csv(path) {
  const text = readFileSync(path, 'utf8').split('\n');
  const head = text[0].split(',');
  for (const line of text.slice(1)) {
    if (!line.trim()) continue;
    const f = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { f.push(cur); cur = ''; } else cur += c;
    }
    f.push(cur.replace(/\r$/, ''));
    yield Object.fromEntries(head.map((h, i) => [h.trim(), f[i] || '']));
  }
}

const file = process.argv[2];
if (!file || !existsSync(file)) { console.log('usage: node tools/import-archive.mjs <all_words.csv>'); process.exit(2); }
const themes = Object.fromEntries(META.themes.map(t => [t.id, t]));
const dictCells = readAll();
const rejected = new Set(lines(join(ROOT, 'dicts', 'rejected.txt')).filter(l => !l.startsWith('#')).map(key));
const freq = new Map();
lines(join(B, 'freq', 'ru_50k.txt')).forEach((l, i) => { const w = key(l.split(' ')[0]); if (!freq.has(w)) freq.set(w, i + 1); });
const words = [];
for (const rows of dictCells.values()) for (const r of rows) if (r.ru) words.push({ ru: r.ru, en: key(r.en) });
const have = new Set(words.map(w => key(w.ru)));

const rows = [...csv(file)];
const report = { file, at: new Date().toISOString(), rows: rows.length, ru: { total: 0, already: 0, new: 0, skipped: {} }, langs: {} };
const skip = why => { report.ru.skipped[why] = (report.ru.skipped[why] || 0) + 1; };
const out = new Map();
for (const r of rows) {
  if (r.language !== 'ru') continue;
  report.ru.total++;
  const ru = r.word.trim(), en = r.english.trim().toLowerCase();
  if (r.topic === 'countries') { skip('country names'); continue; }
  if (r.confidence === '1') { skip('confidence 1'); continue; }
  if (!/^[а-яё]+$/.test(ru) || en.split(' ').length > 2 || !/^[a-z]+(?:[ '-][a-z]+)*$/.test(en)) { skip('format'); continue; }
  if (rejected.has(key(ru))) { skip('rejected'); continue; }
  if (have.has(key(ru))) { report.ru.already++; continue; }
  let th = MAP[r.topic];
  if (!th) { skip('unknown topic'); continue; }
  if ((r.topic === 'nature' || r.topic === 'farm') && ANIMAL.has(r.group)) th = 'animals';
  let age = +r.age;
  if (age <= 10 && (freq.get(key(ru)) || Infinity) > 50000) age = 13;
  const ok = themes[th].ages.filter(a => a >= age).sort((a, b) => a - b)[0];
  if (!ok) { skip('no such age'); continue; }
  const cell = `${th}.${ok}`;
  if (!out.has(cell)) out.set(cell, []);
  out.get(cell).push(`${ru}\t${en}`); have.add(key(ru)); report.ru.new++;
}
mkdirSync(join(B, 'gen'), { recursive: true });
for (const [cell, list] of out) writeFileSync(join(B, 'gen', `${cell}.z.tsv`), list.join('\n') + '\n');

// translations: the archive's word for our English concept, per language
const zip = {};
for (const r of rows) {
  if (!LANGS.includes(r.language) || r.topic === 'countries') continue;
  const m = zip[r.language] || (zip[r.language] = new Map()), e = r.english.trim().toLowerCase(), c = +r.confidence;
  if (!m.has(e) || c > m.get(e)[1]) m.set(e, [r.word.trim(), c]);
}
const read = (dir, lang) => {
  const m = new Map();
  for (const f of (existsSync(join(V, dir)) ? readdirSync(join(V, dir)) : []).filter(f => f.startsWith(lang + '.') && !f.endsWith('.zz.tsv'))) for (const l of lines(join(V, dir, f))) { const [ru, t] = l.split('\t'); if (ru && t) m.set(ru.trim(), t.trim()); }
  return m;
};
mkdirSync(join(V, 'final'), { recursive: true });
for (const lang of LANGS) {
  const A = read('a', lang), Bp = read('b', lang), F = read('final', lang), m = zip[lang] || new Map(), add = [];
  let vote = 0, three = 0;
  for (const w of words) {
    if (F.has(w.ru)) continue;
    const z = m.get(w.en);
    if (!z || !valid(lang, z[0])) continue;
    const a = A.get(w.ru), b = Bp.get(w.ru), same = x => x && norm(x) === norm(z[0]);
    if (z[1] >= 2 && (same(a) || same(b))) { add.push(`${w.ru}\t${same(a) ? a : b}`); vote++; }
    else if (z[1] >= 3 && !a && !b) { add.push(`${w.ru}\t${z[0]}`); three++; }
  }
  writeFileSync(join(V, 'final', `${lang}.zz.tsv`), add.join('\n') + (add.length ? '\n' : ''));
  report.langs[lang] = { archiveWords: m.size, agreedWithOurs: vote, threeSources: three };
}
// 3. concepts the game has no Russian word for: they are played in the languages that have them (a card needs
//    every chosen card language, so Russian players simply do not get them). They are the rows of
//    dicts/<group>/<theme>/<age>.csv whose ru is "?", with the archive words of confidence ≥ 2 in the right script
const STOP_EN = new Set(['bullshit', 'crap', 'shit', 'ass', 'arse', 'damn', 'bitch', 'bastard', 'sex', 'drug', 'drugs', 'porn', 'prostitute', 'brothel', 'rape', 'suicide', 'murder', 'whore', 'idiot', 'moron', 'fool']);
const gameEn = new Set(words.map(w => w.en));
const ruOf = new Map(rows.filter(r => r.language === 'ru').map(r => [r.english.trim().toLowerCase(), key(r.word)]));
const moreCells = new Map(), moreTr = {};
report.concepts = { added: 0, skipped: {} };
const skipC = why => { report.concepts.skipped[why] = (report.concepts.skipped[why] || 0) + 1; };
const seenC = new Set();
for (const r of rows) {
  if (r.language !== 'en') continue;
  const en = r.english.trim().toLowerCase();
  if (seenC.has(en)) continue;
  seenC.add(en);
  if (gameEn.has(en)) { skipC('already in the game'); continue; }
  if (r.topic === 'countries') { skipC('country names'); continue; }
  if (r.confidence === '1') { skipC('confidence 1'); continue; }
  if (en.split(' ').length > 2 || !/^[a-z]+(?:[ '-][a-z]+)*$/.test(en) || en.length > 30) { skipC('format'); continue; }
  if (STOP_EN.has(en) || (ruOf.has(en) && rejected.has(ruOf.get(en)))) { skipC('rejected'); continue; }
  let th = MAP[r.topic];
  if (!th) { skipC('unknown topic'); continue; }
  if ((r.topic === 'nature' || r.topic === 'farm') && ANIMAL.has(r.group)) th = 'animals';
  const age = themes[th].ages.filter(a => a >= +r.age).sort((a, b) => a - b)[0];
  if (!age) { skipC('no such age'); continue; }
  const cell = `${th}.${age}`;
  if (!moreCells.has(cell)) moreCells.set(cell, []);
  moreCells.get(cell).push(en);
  report.concepts.added++;
}
const moreSet = new Set([...moreCells.values()].flat());
for (const r of rows) {
  const en = r.english.trim().toLowerCase();
  if (!moreSet.has(en) || r.language === 'en' || r.language === 'ru' || +r.confidence < 2 || !LANGS.includes(r.language) || !valid(r.language, r.word.trim())) continue;
  const m = moreTr[r.language] || (moreTr[r.language] = new Map());
  if (!m.has(en) || +r.confidence > m.get(en)[1]) m.set(en, [r.word.trim(), +r.confidence]);
}
// the concepts of the archive replace the earlier ones; a concept that stays keeps the words it already has
const oldT = new Map();
for (const [id, rows] of dictCells) {
  for (const r of rows) if (!r.ru) oldT.set(r.en.toLowerCase(), r.t);
  dictCells.set(id, rows.filter(r => r.ru));
}
report.concepts.perLang = Object.fromEntries(LANGS.map(l => [l, 0]));
for (const [cell, list] of moreCells) {
  const rows = dictCells.get(cell) || [];
  for (const en of [...new Set(list)].sort()) {
    const t = Object.assign({}, oldT.get(en));
    for (const lang of LANGS) { const w = moreTr[lang] && moreTr[lang].get(en); if (w) { t[lang] = w[0]; report.concepts.perLang[lang]++; } }
    rows.push({ en, ru: '', t });
  }
  dictCells.set(cell, rows);
}
writeAll(dictCells);
console.log(`Concepts without a Russian word: ${report.concepts.added} added, skipped ${JSON.stringify(report.concepts.skipped)}`);
console.log(`  their words: ${Object.entries(report.concepts.perLang).map(([l, n]) => `${l} ${n}`).join(', ')}`);

writeFileSync(join(B, 'archive-report.json'), JSON.stringify(report, null, 1));
console.log(`Russian: ${report.ru.total}, already in the game ${report.ru.already}, new candidates ${report.ru.new}, skipped ${JSON.stringify(report.ru.skipped)}`);
console.log(`Translations added: ${Object.entries(report.langs).map(([l, x]) => `${l} +${x.agreedWithOurs + x.threeSources}`).join(', ')}`);
