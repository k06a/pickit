// What is new in a release, for the players: src/notes.json, the newest release first, every release in every
// language of the interface. An entry is { "v": "<version>", "text": { "<language>": ["a line", …], … } }.
// The entry of the release that is being prepared says "v": "next": nobody knows its number until it is built, so
// the release build (tools/build.mjs --release) writes the number in. The page carries the newest KEEP entries.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(root, 'src', 'notes.json');
export const KEEP = 2;
export const NEXT = 'next';
export const nextVersion = version => { const v = version.split('.').map(Number); return `${v[0]}.${v[1]}.${v[2] + 1}`; };
export const versionOrder = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };

// The entries as written, checked: what is wrong with them is thrown as one error
export function readNotes(file = FILE) {
  const list = JSON.parse(readFileSync(file, 'utf8'));
  const langs = readdirSync(join(root, 'src', 'i18n')).filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''));
  const bad = [];
  if (!Array.isArray(list)) throw new Error('src/notes.json is a list of releases');
  list.forEach((e, i) => {
    const name = `src/notes.json, entry ${i + 1} (${e && e.v})`;
    if (!e || typeof e.v !== 'string' || !(e.v === NEXT ? i === 0 : /^\d+\.\d+\.\d+$/.test(e.v))) { bad.push(`${name}: "v" is a version like 1.2.3, or "${NEXT}" in the first entry only`); return; }
    if (i > 0 && list[i - 1].v !== NEXT && typeof list[i - 1].v === 'string' && /^\d+\.\d+\.\d+$/.test(list[i - 1].v) && versionOrder(list[i - 1].v, e.v) <= 0) bad.push(`${name}: the newest release comes first`);
    const text = e.text || {}, n = (text.en || []).length;
    if (!n) bad.push(`${name}: no English lines`);
    if (i >= KEEP) return; // older entries are history: the page does not carry them
    for (const l of langs) {
      const lines = text[l];
      if (!Array.isArray(lines) || lines.length !== n || lines.some(s => typeof s !== 'string' || !s.trim())) bad.push(`${name}: ${l} has to have ${n} line(s), as English has`);
    }
    for (const l of Object.keys(text)) if (!langs.includes(l)) bad.push(`${name}: "${l}" is not a language of the interface`);
  });
  if (bad.length) throw new Error(bad.join('\n'));
  return list;
}

// The entries the page of this version carries: the newest KEEP, "next" being the version after the published one
// (or the very version of a release build)
export function pageNotes(version, release, list = readNotes()) {
  const next = release ? version : nextVersion(version);
  if (list.some(e => e.v !== NEXT && versionOrder(e.v, next) >= 0)) throw new Error(`src/notes.json names version ${next} or a later one: the entry of the coming release says "v": "${NEXT}"`);
  return list.slice(0, KEEP).map(e => ({ v: e.v === NEXT ? next : e.v, text: e.text }));
}

// A release has got its number: it is written into the file in place of "next", the rest of the file as it was
export function stampNotes(version, file = FILE) {
  const src = readFileSync(file, 'utf8'), out = src.replace(`"v": "${NEXT}"`, `"v": "${version}"`);
  if (out !== src) writeFileSync(file, out);
  return out !== src;
}
