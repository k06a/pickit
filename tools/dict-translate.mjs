#!/usr/bin/env node
// Translation of the dictionaries into more card languages (the AI step runs as agents in a workflow):
//
//   split [--size N]   dicts/*.tsv → build/dict/tr/in/NN.tsv, "russian<TAB>english<TAB>theme.age" chunks;
//                      prints {"chunks": ["01", ...]} — the same chunks are used for every language
//   assemble <lang>    build/dict/tr/out/<lang>.NN.tsv ("russian<TAB>translation") → dicts/tr/<lang>.tsv,
//                      keeping only entries for words that exist and a clean one-line translation
//   status             coverage of every dicts/tr/<lang>.tsv
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintFile, THEMES } from './lint-dict.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const IN = join(ROOT, 'build', 'dict', 'tr', 'in'), OUT = join(ROOT, 'build', 'dict', 'tr', 'out'), TR = join(ROOT, 'dicts', 'tr');
const lines = p => readFileSync(p, 'utf8').split('\n').map(l => l.replace(/\r$/, '')).filter(l => l.trim());

function words() {
  const out = [];
  for (const t of THEMES) for (const a of t.ages) {
    const f = join(ROOT, 'dicts', `${t.id}.${a}.tsv`);
    if (existsSync(f)) for (const e of lintFile(f).entries) out.push({ ru: e.ru, en: e.en, cell: `${t.id}.${a}` });
  }
  return out;
}

function split(size) {
  rmSync(IN, { recursive: true, force: true });
  mkdirSync(IN, { recursive: true });
  const all = words(), chunks = [];
  for (let i = 0; i * size < all.length; i++) {
    const id = String(i + 1).padStart(2, '0');
    writeFileSync(join(IN, id + '.tsv'), all.slice(i * size, (i + 1) * size).map(w => `${w.ru}\t${w.en}\t${w.cell}`).join('\n') + '\n');
    chunks.push(id);
  }
  console.log(JSON.stringify({ words: all.length, chunks }));
}

function assemble(lang) {
  const known = new Set(words().map(w => w.ru));
  const map = new Map();
  let bad = 0;
  for (const f of (existsSync(OUT) ? readdirSync(OUT) : []).filter(f => f.startsWith(lang + '.') && f.endsWith('.tsv')).sort()) {
    for (const l of lines(join(OUT, f))) {
      const [ru, tr, extra] = l.split('\t');
      const v = (tr || '').trim();
      if (!ru || !known.has(ru.trim()) || !v || extra !== undefined || v.length > 40 || /[\t\n<>{}]/.test(v)) { bad++; continue; }
      map.set(ru.trim(), v);
    }
  }
  mkdirSync(TR, { recursive: true });
  writeFileSync(join(TR, lang + '.tsv'), [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ru')).map(([ru, tr]) => `${ru}\t${tr}`).join('\n') + '\n');
  console.log(`${lang}: ${map.size} of ${known.size} words translated (${Math.round(map.size / Math.max(1, known.size) * 100)}%), ${bad} lines rejected`);
}

function status() {
  const known = new Set(words().map(w => w.ru));
  for (const f of (existsSync(TR) ? readdirSync(TR) : []).filter(f => f.endsWith('.tsv')).sort()) {
    const have = lines(join(TR, f)).filter(l => known.has(l.split('\t')[0])).length;
    console.log(`${f.replace('.tsv', '')}: ${have}/${known.size} (${Math.round(have / Math.max(1, known.size) * 100)}%)`);
  }
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'split') split(+(args[args.indexOf('--size') + 1]) || 1500);
else if (cmd === 'assemble' && args[0]) assemble(args[0]);
else if (cmd === 'status') status();
else { console.log('usage: node tools/dict-translate.mjs split [--size N] | assemble <lang> | status'); process.exit(2); }
