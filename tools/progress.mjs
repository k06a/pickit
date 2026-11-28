#!/usr/bin/env node
// Progress of the background dictionary work, read from the files the agents and scripts write:
//   node tools/progress.mjs            once
//   node tools/progress.mjs --watch    rereads every 10 seconds, the clock ticks every second (run it in a terminal)
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const B = join(ROOT, 'build', 'dict'), V = join(B, 'vote');
const LANGS = ['es', 'fr', 'pt', 'it', 'de', 'uk', 'be', 'tr', 'id', 'fil', 'zh', 'ja', 'ko', 'vi', 'th', 'ar', 'fa', 'ur', 'sw', 'bn', 'hi', 'mr', 'pa', 'ta', 'te'];
const ls = d => (existsSync(d) ? readdirSync(d) : []);
const rows = p => (existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter(l => l.trim()) : []);
const count = (d, re) => ls(d).filter(f => re.test(f)).length;
const sumLines = (d, re) => ls(d).filter(f => re.test(f)).reduce((n, f) => n + rows(join(d, f)).length, 0);
const bar = (done, total, w = 22) => { const f = total ? Math.min(1, done / total) : 0, k = Math.round(f * w); return '█'.repeat(k) + '░'.repeat(w - k) + ` ${String(Math.round(f * 100)).padStart(3)}%`; };
const time = d => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function report() {
  const out = [];

  // 1. the open-lexicon archive (tools/import-archive.mjs)
  const rep = existsSync(join(B, 'archive-report.json')) ? JSON.parse(readFileSync(join(B, 'archive-report.json'), 'utf8')) : null;
  out.push('Archive of open lexicons (hat_dictionaries.zip):');
  if (!rep) out.push('  not imported yet: node tools/import-archive.mjs <all_words.csv>');
  else {
    const sk = Object.entries(rep.ru.skipped).map(([k, v]) => `${k} ${v}`).join(', ');
    out.push(`  Russian words ${rep.ru.total}: already in the game ${rep.ru.already}, new ${rep.ru.new}; skipped: ${sk}`);
    const tr = Object.values(rep.langs).reduce((n, x) => n + x.agreedWithOurs + x.threeSources, 0);
    out.push(`  translations taken from it: ${tr} (agreeing with one of ours, or confirmed by 3+ sources)`);
  }
  out.push('');

  // 2. dictionary translations: chunks 01–27 (the first 10,747 words) and 28+ (words added later)
  const chunks = ls(join(V, 'in')).filter(f => /^\d+\.tsv$/.test(f)).map(f => ({ id: f.slice(0, -4), n: rows(join(V, 'in', f)).length }));
  const words = chunks.reduce((n, c) => n + c.n, 0);
  const part = (name, list) => {
    const n = list.reduce((s, c) => s + c.n, 0) * LANGS.length;
    const has = (dir, c) => LANGS.reduce((s, l) => s + rows(join(V, dir, `${l}.${c.id}.tsv`)).length, 0);
    const a = list.reduce((s, c) => s + has('a', c), 0), b = list.reduce((s, c) => s + has('b', c), 0);
    const settled = list.reduce((s, c) => s + LANGS.filter(l => rows(join(V, 'final', `${l}.${c.id}.tsv`)).length >= c.n * 0.97).length, 0);
    out.push(`  ${name.padEnd(28)} pass a ${bar(a, n, 14)}  pass b ${bar(b, n, 14)}  settled ${bar(settled, list.length * LANGS.length, 14)}`);
  };
  out.push(`Translations of ${words} words into ${LANGS.length} card languages (two independent passes, a third and an editor where they differ):`);
  part('first words (chunks 01–27)', chunks.filter(c => +c.id <= 27));
  part('new words (chunks 28+)', chunks.filter(c => +c.id > 27));
  const known = new Set(chunks.flatMap(c => rows(join(V, 'in', `${c.id}.tsv`)).map(l => l.split('\t')[0])));
  out.push('  ready per language (counted in the game; offered from 300 words):');
  const per = LANGS.map(l => {
    const done = new Set();
    for (const f of ls(join(V, 'final')).filter(f => f.startsWith(l + '.'))) for (const r of rows(join(V, 'final', f))) { const ru = r.split('\t')[0]; if (known.has(ru)) done.add(ru); }
    return `  ${l.padEnd(4)}${bar(done.size, words, 14)}`;
  });
  for (let i = 0; i < per.length; i += 3) out.push('  ' + per.slice(i, i + 3).join('   '));
  out.push('');

  // 3. dictionaries: filling the empty topics, the 25+ column, reviews
  const gen = join(B, 'gen'), rf = join(B, 'review-fill'), r = join(B, 'review');
  out.push('Dictionaries:');
  out.push(`  empty topics: authors     ${bar(count(gen, /\.d\.tsv$/), 56)} (${sumLines(gen, /\.d\.tsv$/)} candidates)`);
  out.push(`  frequent nouns sorted     ${bar(count(join(B, 'freq'), /\.out\.tsv$/), 5)}`);
  out.push(`  review of all topics      ${bar(count(rf, /\.keep\.tsv$/), count(rf, /\.in\.tsv$/))} (${count(rf, /\.keep\.tsv$/)}/${count(rf, /\.in\.tsv$/)} chunks)`);
  out.push(`  25+: authors              ${bar(count(gen, /\.25\.u\.tsv$/), 30)} (${sumLines(gen, /\.u\.tsv$/)} candidates)`);
  out.push(`  25+: review               ${bar(count(r, /\.25\.\d+\.keep\.tsv$/), count(r, /\.25\.\d+\.in\.tsv$/))} (${count(r, /\.25\.\d+\.keep\.tsv$/)}/${count(r, /\.25\.\d+\.in\.tsv$/)} chunks)`);
  const inGame = ls(join(ROOT, 'dicts')).filter(f => /^[a-z]+\.\d+\.tsv$/.test(f)).reduce((n, f) => n + rows(join(ROOT, 'dicts', f)).length, 0);
  out.push(`  words in the game now: ${inGame}`);
  out.push('');

  // 4. the automatic refresh (tools/refresh.sh, every 5 minutes)
  const log = join(B, 'refresh.log');
  if (existsSync(log)) {
    const last = rows(log).slice(-1)[0] || '';
    out.push(`Auto-publish every 5 min: last run ${time(statSync(log).mtime)} — ${last}`);
  } else out.push('Auto-publish: not running');
  return out.join('\n');
}

if (process.argv.includes('--watch')) {
  const EVERY = 10;
  let text = '', at = new Date(), left = 0;
  setInterval(() => {
    if (left <= 0) { text = report(); at = new Date(); left = EVERY; }
    process.stdout.write('\x1b[2J\x1b[H' + `PICKIT background work · now ${time(new Date())} · read at ${time(at)} · next in ${left} s\n\n` + text + '\n');
    left--;
  }, 1000);
} else console.log(`PICKIT background work · ${time(new Date())}\n\n` + report());
