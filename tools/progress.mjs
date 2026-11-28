#!/usr/bin/env node
// Progress of the background dictionary work, read from the files the agents write:
//   node tools/progress.mjs            once
//   node tools/progress.mjs --watch    every 10 seconds, with a clock that ticks every second (run it in a terminal)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const B = join(ROOT, 'build', 'dict');
const ls = d => (existsSync(d) ? readdirSync(d) : []);
const count = (d, re) => ls(d).filter(f => re.test(f)).length;
const lines = p => readFileSync(p, 'utf8').split('\n').filter(l => l.trim()).length;
const sumLines = (d, re) => ls(d).filter(f => re.test(f)).reduce((n, f) => n + lines(join(d, f)), 0);
const bar = (done, total, w = 24) => { const f = total ? Math.min(1, done / total) : 0; return '█'.repeat(Math.round(f * w)) + '░'.repeat(w - Math.round(f * w)) + ` ${Math.round(f * 100)}%`; };

function report() {
  const out = [];

  // dictionary translations: two passes, then agreement into final/
  const V = join(B, 'vote'), words = ls(join(V, 'in')).reduce((n, f) => n + lines(join(V, 'in', f)), 0);
  const LANGS = ['es', 'fr', 'pt', 'it', 'de', 'uk', 'be', 'tr', 'id', 'fil', 'zh', 'ja', 'ko', 'vi', 'th', 'ar', 'fa', 'ur', 'sw', 'bn', 'hi', 'mr', 'pa', 'ta', 'te'];
  out.push(`Translations of ${words} words (a language is offered in the game at 90%):`);
  const a = sumLines(join(V, 'a'), /\.tsv$/), b = sumLines(join(V, 'b'), /\.tsv$/), all = words * LANGS.length;
  out.push(`  pass a   ${bar(a, all)}`, `  pass b   ${bar(b, all)}`);
  for (const l of LANGS) out.push(`  ${l.padEnd(4)}     ${bar(sumLines(join(V, 'final'), new RegExp(`^${l}\\.\\d+\\.tsv$`)), words)}`);
  out.push('');

  // filling the empty topics and the 25+ column
  const gen = join(B, 'gen');
  out.push('Dictionaries:');
  out.push(`  empty topics: authors ${bar(count(gen, /\.d\.tsv$/), 56)} (${sumLines(gen, /\.d\.tsv$/)} candidates)`);
  out.push(`  frequent nouns sorted   ${bar(count(join(B, 'freq'), /\.out\.tsv$/), 5)}`);
  const rf = join(B, 'review-fill');
  out.push(`  review of all topics    ${bar(count(rf, /\.keep\.tsv$/), count(rf, /\.in\.tsv$/))} (${count(rf, /\.keep\.tsv$/)}/${count(rf, /\.in\.tsv$/)} chunks)`);
  out.push(`  25+: authors            ${bar(count(gen, /\.25\.u\.tsv$/), 30)} (${sumLines(gen, /\.u\.tsv$/)} candidates)`);
  const r = join(B, 'review');
  out.push(`  25+: review             ${bar(count(r, /\.25\.\d+\.keep\.tsv$/), count(r, /\.25\.\d+\.in\.tsv$/))} (${count(r, /\.25\.\d+\.keep\.tsv$/)}/${count(r, /\.25\.\d+\.in\.tsv$/)} chunks)`);
  return out.join('\n');
}

const time = d => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
if (process.argv.includes('--watch')) {
  const EVERY = 10;
  let text = '', at = new Date(), left = 0;
  setInterval(() => {
    if (left <= 0) { text = report(); at = new Date(); left = EVERY; }
    process.stdout.write('\x1b[2J\x1b[H' + `PICKIT background work · now ${time(new Date())} · read at ${time(at)} · next in ${left} s\n\n` + text + '\n');
    left--;
  }, 1000);
} else console.log(`PICKIT background work · ${time(new Date())}\n\n` + report());
