#!/usr/bin/env node
// Deterministic steps of the dictionary pipeline (the AI steps — generation, proofreading,
// child-safety check — run as agents in a workflow and only read/write files under build/dict):
//
//   merge     build/dict/gen/<theme>.<age>.<k>.tsv + the Russian words of dicts/ (tools/dict-store.mjs)
//             → build/dict/merged/<theme>.<age>.tsv  (valid, deduplicated, "ru<TAB>en<TAB>votes")
//   split     merged cells → build/dict/review/<theme>.<age>.<nn>.in.tsv chunks; prints the chunk list as JSON
//   assemble  build/dict/review/<id>.keep.tsv (+ <id>.move.tsv, build/dict/safety/*.json)
//             → dicts/<group>/<theme>/<age>.csv (translations follow their words)
//
// Dedup rules: one Russian word lives in exactly one cell. It goes to the theme where most sources
// proposed it, and to the youngest age proposed within that theme. Two Russian words with the same
// English translation cannot share a cell (the one with more votes stays).
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkEntry, keyOf, THEMES } from './lint-dict.mjs';
import { ruCells, replaceRuCells } from './dict-store.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const B = join(ROOT, 'build', 'dict');
// PICKIT_REVIEW=<name> gives a run its own review folder (build/dict/review-<name>), so two runs never clash
const DIR = { gen: join(B, 'gen'), merged: join(B, 'merged'), review: join(B, process.env.PICKIT_REVIEW ? 'review-' + process.env.PICKIT_REVIEW : 'review'), safety: join(B, 'safety'), freq: join(B, 'freq') };
const ORDER = new Map(THEMES.map((t, i) => [t.id, i]));
const AGES = new Map(THEMES.map(t => [t.id, t.ages]));
const ls = d => (existsSync(d) ? readdirSync(d).sort() : []);
const lines = p => readFileSync(p, 'utf8').split('\n').map(l => l.replace(/\r$/, '')).filter(l => l.trim());
const byRu = (a, b) => a.ru.localeCompare(b.ru, 'ru') || a.en.localeCompare(b.en, 'en');
// a copy of the Russian words of every cell, "ru<TAB>en", before they are replaced
const backupRu = dir => { for (const [id, rows] of ruCells()) writeFileSync(join(dir, id + '.tsv'), rows.map(r => r.join('\t')).join('\n') + '\n'); };
const cellOf = (theme, age) => `${theme}.${age}`;
const validCell = (theme, age) => ORDER.has(theme) && AGES.get(theme).includes(age);
const normRu = s => s.trim().replace(/\s+/g, ' ').replace(/^./, c => c.toLowerCase());
const normEn = s => s.trim().replace(/\s+/g, ' ');
const mostCommon = arr => {
  const n = new Map();
  for (const x of arr) n.set(x, (n.get(x) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0][0];
};

// Within a cell, two Russian words may not share one English translation: keep the better-voted one
function dropEnglishCollisions(rows) {
  const best = new Map(), dropped = [];
  for (const r of rows.slice().sort((a, b) => (b.votes || 0) - (a.votes || 0) || byRu(a, b))) {
    const k = keyOf(r.en);
    if (best.has(k)) dropped.push(r); else best.set(k, r);
  }
  return { rows: [...best.values()].sort(byRu), dropped };
}

function merge() {
  const props = new Map(); // ru key → proposals
  const stats = {};
  const stat = cell => (stats[cell] ||= { raw: 0, invalid: 0, kept: 0, enDropped: 0, invalidSamples: [] });
  const add = (theme, age, src, line) => {
    const cell = cellOf(theme, age), st = stat(cell);
    st.raw++;
    const parts = line.split('\t');
    const ru = normRu(parts[0] || ''), en = normEn(parts[1] || '');
    const errs = ru && en ? checkEntry(ru, en, age) : ['empty field'];
    if (errs.length) { st.invalid++; if (st.invalidSamples.length < 8) st.invalidSamples.push(`${line} — ${errs[0]}`); return; }
    const k = keyOf(ru);
    if (!props.has(k)) props.set(k, []);
    props.get(k).push({ theme, age, ru, en, src });
  };
  for (const f of ls(DIR.gen)) {
    const m = /^([a-z]+)\.(\d+)\.([\w-]+)\.tsv$/.exec(f);
    if (!m || !validCell(m[1], +m[2])) { console.error(`skip ${f}: not a <theme>.<age>.<k>.tsv of a known cell`); continue; }
    for (const l of lines(join(DIR.gen, f))) add(m[1], +m[2], f, l);
  }
  // frequent nouns from an open noun list, sorted into themes and ages by an agent:
  // build/dict/freq/NN.out.tsv, "russian<TAB>english<TAB>theme<TAB>age"
  for (const f of ls(DIR.freq).filter(f => /^\d+\.out\.tsv$/.test(f))) {
    for (const l of lines(join(DIR.freq, f))) {
      const [ru, en, theme, age] = l.split('\t');
      if (validCell(theme, +age)) add(theme, +age, 'freq:' + f, `${ru}\t${en}`);
    }
  }
  // reviewed dictionaries from before the pipeline run are one more source; build/dict/seed keeps them
  // apart from dicts/ (which may hold an interim, unreviewed set while the pipeline is running)
  const seedDir = join(B, 'seed');
  if (existsSync(seedDir)) for (const f of ls(seedDir)) {
    const m = /^([a-z]+)\.(\d+)\.tsv$/.exec(f);
    if (m && validCell(m[1], +m[2])) for (const l of lines(join(seedDir, f))) add(m[1], +m[2], 'seed:' + f, l);
  } else for (const [id, rows] of ruCells()) {
    const [theme, age] = id.split('.');
    if (validCell(theme, +age)) for (const [ru, en] of rows) add(theme, +age, 'seed:' + id, `${ru}\t${en}`);
  }

  const cells = new Map();
  for (const list of props.values()) {
    const sources = new Set(list.map(p => p.src));
    const perTheme = new Map();
    for (const p of list) {
      if (!perTheme.has(p.theme)) perTheme.set(p.theme, new Set());
      perTheme.get(p.theme).add(p.src);
    }
    const theme = [...perTheme.entries()].sort((a, b) => b[1].size - a[1].size || ORDER.get(a[0]) - ORDER.get(b[0]))[0][0];
    const inTheme = list.filter(p => p.theme === theme);
    const age = Math.min(...inTheme.map(p => p.age));
    const ru = mostCommon(list.map(p => p.ru));
    // the most common translation that also fits the limits of the chosen age
    const ens = new Map();
    for (const p of inTheme) { const k = keyOf(p.en); if (!ens.has(k)) ens.set(k, { en: p.en, n: 0 }); ens.get(k).n++; }
    const en = [...ens.values()].sort((a, b) => b.n - a.n).map(x => x.en).find(e => !checkEntry(ru, e, age).length);
    if (!en) continue;
    const cell = cellOf(theme, age);
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push({ ru, en, votes: sources.size });
  }

  rmSync(DIR.merged, { recursive: true, force: true });
  mkdirSync(DIR.merged, { recursive: true });
  let total = 0;
  for (const [cell, rows] of [...cells.entries()].sort()) {
    const r = dropEnglishCollisions(rows), st = stat(cell);
    st.kept = r.rows.length;
    st.enDropped = r.dropped.length;
    total += r.rows.length;
    writeFileSync(join(DIR.merged, cell + '.tsv'), r.rows.map(x => `${x.ru}\t${x.en}\t${x.votes}`).join('\n') + '\n');
  }
  writeFileSync(join(DIR.merged, 'report.json'), JSON.stringify(stats, null, 1));
  const raw = Object.values(stats).reduce((n, s) => n + s.raw, 0), invalid = Object.values(stats).reduce((n, s) => n + s.invalid, 0);
  console.log(`merge: ${raw} candidate lines, ${invalid} invalid, ${total} unique words in ${cells.size} cells`);
  for (const [cell, s] of Object.entries(stats).sort()) console.log(`  ${cell}: ${s.raw} → ${s.kept}`);
}

// How familiar a word is in speech: its rank in a frequency list of film subtitles (build/dict/freq/ru_50k.txt,
// "form count" per line, most frequent first); "-" when it is not among the 50,000 most frequent forms
function freqRanks() {
  const f = join(DIR.freq, 'ru_50k.txt'), m = new Map();
  if (existsSync(f)) lines(f).forEach((l, i) => { const w = l.split(' ')[0].toLowerCase().replace(/ё/g, 'е'); if (!m.has(w)) m.set(w, i + 1); });
  return m;
}
function split(size) {
  const rank = freqRanks();
  mkdirSync(DIR.review, { recursive: true });
  for (const f of ls(DIR.review)) if (f.endsWith('.in.tsv')) rmSync(join(DIR.review, f));
  const chunks = [];
  for (const f of ls(DIR.merged).filter(f => f.endsWith('.tsv'))) {
    const cell = f.replace(/\.tsv$/, ''), rows = lines(join(DIR.merged, f));
    const parts = Math.max(1, Math.ceil(rows.length / size)), per = Math.ceil(rows.length / parts);
    for (let i = 0; i < parts; i++) {
      const id = `${cell}.${String(i + 1).padStart(2, '0')}`;
      const part = rows.slice(i * per, (i + 1) * per).map(r => `${r}\t${rank.get(r.split('\t')[0].toLowerCase().replace(/ё/g, 'е')) || '-'}`);
      writeFileSync(join(DIR.review, id + '.in.tsv'), part.join('\n') + '\n');
      chunks.push({ id, cell, n: part.length });
    }
  }
  console.log(JSON.stringify({ chunks }));
}

function assemble(allowMissing) {
  const ids = ls(DIR.review).filter(f => f.endsWith('.in.tsv')).map(f => f.replace(/\.in\.tsv$/, ''));
  const missing = ids.filter(id => !existsSync(join(DIR.review, id + '.keep.tsv')));
  if (missing.length && !allowMissing) { console.log(`assemble: ${missing.length} chunks have no .keep.tsv: ${missing.join(', ')}`); process.exit(1); }
  const remove = new Set();
  for (const f of ls(DIR.safety).filter(f => f.endsWith('.json'))) {
    for (const x of JSON.parse(readFileSync(join(DIR.safety, f), 'utf8'))) remove.add(`${x.cell}|${keyOf(x.ru)}`);
  }
  const cells = new Map(), seen = new Map();
  let invalid = 0, removed = 0, moved = 0;
  const put = (theme, age, ru, en) => {
    ru = normRu(ru); en = normEn(en);
    if (!ru || !en || checkEntry(ru, en, age).length) { invalid++; return; }
    const cell = cellOf(theme, age), k = keyOf(ru);
    if (remove.has(`${cell}|${k}`)) { removed++; return; }
    const prev = seen.get(k);
    if (prev) { // already placed: keep the younger age of the same theme, otherwise the first theme
      if (!(prev.theme === theme && age < prev.age)) return;
      cells.get(prev.cell).delete(k);
    }
    if (!cells.has(cell)) cells.set(cell, new Map());
    cells.get(cell).set(k, { ru, en });
    seen.set(k, { theme, age, cell });
  };
  const sorted = ids.filter(id => !missing.includes(id)).sort((a, b) => {
    const [ta, aa] = a.split('.'), [tb, ab] = b.split('.');
    return ORDER.get(ta) - ORDER.get(tb) || aa - ab || a.localeCompare(b);
  });
  for (const id of sorted) {
    const [theme, ageS] = id.split('.'), age = +ageS;
    for (const l of lines(join(DIR.review, id + '.keep.tsv'))) { const [ru, en] = l.split('\t'); put(theme, age, ru || '', en || ''); }
    const mv = join(DIR.review, id + '.move.tsv');
    if (existsSync(mv)) for (const l of lines(mv)) {
      const [ru, en, to] = l.split('\t');
      const target = validCell(theme, +to) ? +to : age;
      if (target !== age) moved++;
      put(theme, target, ru || '', en || '');
    }
  }
  let total = 0;
  const report = [];
  // keep a copy of the current dictionaries before replacing them
  const backup = join(B, 'backup', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(backup, { recursive: true });
  backupRu(backup);
  const next = new Map();
  for (const [cell, map] of [...cells.entries()].sort()) {
    const r = dropEnglishCollisions([...map.values()]);
    if (!r.rows.length) continue;
    next.set(cell, r.rows.map(x => [x.ru, x.en]));
    total += r.rows.length;
    report.push(`  ${cell}: ${r.rows.length}`);
  }
  replaceRuCells(next);
  console.log(`assemble: ${total} words in ${report.length} cells (moved ${moved}, removed for safety ${removed}, invalid ${invalid}${missing.length ? `, MISSING chunks ${missing.length}` : ''})`);
  console.log(report.join('\n'));
}

// Interim dictionaries while review is still running: merged candidates (valid, deduplicated)
// proposed by at least minVotes independent authors go straight into dicts/
// Adds to dicts/ only the merged words that are not there yet, keeping every edit made in dicts/ by hand:
// never a word from dicts/rejected.txt, never a second Russian word with the same English inside a cell
function append() {
  const key = s => s.trim().toLowerCase().replace(/ё/g, 'е');
  const rejected = new Set((existsSync(join(ROOT, 'dicts', 'rejected.txt')) ? lines(join(ROOT, 'dicts', 'rejected.txt')) : []).filter(l => !l.startsWith('#')).map(key));
  const have = new Set();
  const cellRows = new Map();
  for (const [id, list] of ruCells()) {
    const rows = list.map(r => r.join('\t'));
    cellRows.set(id, rows);
    for (const l of rows) have.add(key(l.split('\t')[0]));
  }
  let added = 0, dupEn = 0;
  for (const f of ls(DIR.merged).filter(f => f.endsWith('.tsv') && f !== 'report.json')) {
    const cell = f.replace(/\.tsv$/, ''), rows = cellRows.get(cell) || [];
    const ens = new Set(rows.map(l => (l.split('\t')[1] || '').trim().toLowerCase()));
    let changed = false;
    for (const l of lines(join(DIR.merged, f))) {
      const [ru, en] = l.split('\t');
      if (!ru || !en || have.has(key(ru)) || rejected.has(key(ru))) continue;
      if (ens.has(en.trim().toLowerCase())) { dupEn++; continue; }
      rows.push(`${ru}\t${en}`); have.add(key(ru)); ens.add(en.trim().toLowerCase()); added++; changed = true;
    }
    if (changed) cellRows.set(cell, rows);
  }
  if (added) replaceRuCells(new Map([...cellRows].map(([id, rows]) => [id, rows.map(l => l.split('\t').slice(0, 2))])));
  console.log(`append: ${added} new words added to dicts/, ${dupEn} skipped (same English already in the cell)`);
}

// Applies an editors' review (PICKIT_REVIEW=<name> picks its folder) to dicts/, keeping hand edits:
// in every reviewed cell the dropped and moved words leave, kept ones take the editors' spelling and translation
// and join if new, moved ones join the age the editors chose; dropped words go to dicts/rejected.txt
function applyReview() {
  const key = s => s.trim().toLowerCase().replace(/ё/g, 'е');
  const rejFile = join(ROOT, 'dicts', 'rejected.txt');
  const rejected = new Set((existsSync(rejFile) ? lines(rejFile) : []).filter(l => !l.startsWith('#')).map(key));
  const cells = ruCells();
  const keep = new Map(), moves = [], drop = new Set(), gone = new Set(), reviewed = new Set();
  for (const f of ls(DIR.review).filter(f => f.endsWith('.in.tsv'))) {
    const id = f.replace(/\.in\.tsv$/, ''), base = join(DIR.review, id);
    if (!existsSync(base + '.keep.tsv')) continue;
    const cell = id.split('.').slice(0, 2).join('.'), theme = cell.split('.')[0];
    reviewed.add(cell);
    const k = lines(base + '.keep.tsv').map(l => l.split('\t')).filter(r => r[0] && r[1]);
    const m = (existsSync(base + '.move.tsv') ? lines(base + '.move.tsv') : []).map(l => l.split('\t')).filter(r => r[0] && r[1] && r[2]);
    for (const r of k) { if (!keep.has(cell)) keep.set(cell, []); keep.get(cell).push(r); }
    for (const [ru, en, lvl] of m) { const a = parseInt(lvl, 10); if (validCell(theme, a)) { moves.push([`${theme}.${a}`, ru, en]); gone.add(key(ru)); } }
    const out = new Set([...k, ...m].map(r => key(r[0])));
    for (const l of lines(join(DIR.review, f))) { const ru = l.split('\t')[0]; if (ru && !out.has(key(ru))) { drop.add(ru); gone.add(key(ru)); } }
  }
  let removed = 0, fixed = 0, added = 0, moved = 0;
  for (const cell of reviewed) {
    const kept = new Map((keep.get(cell) || []).map(r => [key(r[0]), r]));
    const rows = (cells.get(cell) || []).filter(r => { if (gone.has(key(r[0])) && !kept.has(key(r[0]))) { removed++; return false; } return true; })
      .map(r => { const k = kept.get(key(r[0])); if (k && (k[0] !== r[0] || k[1] !== r[1])) { fixed++; return [k[0], k[1]]; } return r; });
    cells.set(cell, rows);
  }
  const have = new Set([...cells.values()].flat().map(r => key(r[0])));
  const put = (cell, ru, en) => {
    const rows = cells.get(cell) || [];
    if (have.has(key(ru)) || rejected.has(key(ru)) || rows.some(r => r[1].toLowerCase() === en.toLowerCase()) || checkEntry(ru, en, +cell.split('.')[1]).length) return false;
    rows.push([ru, en]); cells.set(cell, rows); have.add(key(ru)); return true;
  };
  for (const [cell, list] of keep) for (const [ru, en] of list) if (put(cell, ru, en)) added++;
  for (const [cell, ru, en] of moves) if (put(cell, ru, en)) moved++;
  replaceRuCells(new Map([...cells].map(([cell, rows]) => [cell, rows.map(r => [r[0], r[1]])])));
  const newRej = [...drop].filter(w => !rejected.has(key(w)));
  if (newRej.length) writeFileSync(rejFile, readFileSync(rejFile, 'utf8') + `# dropped by the editors of review "${process.env.PICKIT_REVIEW || 'review'}", ${new Date().toISOString().slice(0, 10)}\n` + newRej.sort().join('\n') + '\n');
  console.log(`apply: ${reviewed.size} reviewed cells; removed ${removed}, fixed ${fixed}, new kept ${added}, moved ${moved}; ${newRej.length} new rejects`);
}

// Review chunks of only the merged words that are not in dicts/ yet and not rejected (PICKIT_REVIEW picks the
// folder); prints {"chunks": [...]} like split
function splitNew(size) {
  const key = s => s.trim().toLowerCase().replace(/ё/g, 'е');
  const rejFile = join(ROOT, 'dicts', 'rejected.txt');
  const rejected = new Set((existsSync(rejFile) ? lines(rejFile) : []).filter(l => !l.startsWith('#')).map(key));
  const have = new Set();
  for (const rows of ruCells().values()) for (const [ru] of rows) have.add(key(ru));
  rmSync(DIR.review, { recursive: true, force: true });
  mkdirSync(DIR.review, { recursive: true });
  const rank = freqRanks(), chunks = [];
  for (const f of ls(DIR.merged).filter(f => f.endsWith('.tsv'))) {
    const cell = f.replace(/\.tsv$/, '');
    const rows = lines(join(DIR.merged, f)).filter(r => { const k = key(r.split('\t')[0]); return !have.has(k) && !rejected.has(k); });
    for (let i = 0; i * size < rows.length; i++) {
      const id = `${cell}.${String(i + 1).padStart(2, '0')}`, part = rows.slice(i * size, (i + 1) * size).map(r => `${r}\t${rank.get(key(r.split('\t')[0])) || '-'}`);
      writeFileSync(join(DIR.review, id + '.in.tsv'), part.join('\n') + '\n');
      chunks.push({ id, cell, n: part.length });
    }
  }
  console.log(JSON.stringify({ chunks }));
}

function interim(minVotes) {
  const backup = join(B, 'backup', 'interim-' + new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(backup, { recursive: true });
  backupRu(backup);
  const next = new Map();
  let total = 0, cells = 0;
  for (const f of ls(DIR.merged).filter(f => f.endsWith('.tsv'))) {
    const rows = lines(join(DIR.merged, f)).map(l => l.split('\t')).filter(r => +r[2] >= minVotes);
    if (!rows.length) continue;
    next.set(f.replace(/\.tsv$/, ''), rows.map(r => [r[0], r[1]]));
    total += rows.length; cells++;
  }
  replaceRuCells(next);
  console.log(`interim: ${total} words in ${cells} cells (proposed by at least ${minVotes} authors)`);
}

const [cmd, ...args] = process.argv.slice(2);
const opt = (flag, def) => { const i = args.indexOf(flag); return i >= 0 ? +args[i + 1] || def : def; };
if (cmd === 'merge') merge();
else if (cmd === 'split') split(opt('--size', 350));
else if (cmd === 'assemble') assemble(args.includes('--allow-missing'));
else if (cmd === 'append') append();
else if (cmd === 'apply') applyReview();
else if (cmd === 'split-new') splitNew(opt('--size', 400));
else if (cmd === 'interim') interim(opt('--min-votes', 1));
else { console.log('usage: node tools/dict-pipeline.mjs merge | split [--size N] | split-new [--size N] | assemble [--allow-missing] | append | apply | interim [--min-votes N]'); process.exit(2); }
