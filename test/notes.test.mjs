// What is new in a release (src/notes.json, tools/notes.mjs): the file as it is, and the rules it is read by.
// node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readNotes, pageNotes, stampNotes, nextVersion, versionOrder, KEEP, NEXT } from '../tools/notes.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const langs = readdirSync(join(root, 'src/i18n')).filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''));
const version = readFileSync(join(root, 'VERSION'), 'utf8').trim();
const text = lines => Object.fromEntries(langs.map(l => [l, lines.map(s => `${s} (${l})`)]));
// a notes file of its own, to try the rules on
function withFile(list, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'pickit-notes-')), f = join(dir, 'notes.json');
  try { writeFileSync(f, typeof list === 'string' ? list : JSON.stringify(list, null, 1)); return fn(f); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('src/notes.json: every entry the page carries is in every language, line for line', () => {
  const list = readNotes();
  assert.ok(list.length > 0);
  for (const e of list.slice(0, KEEP)) {
    assert.deepEqual(Object.keys(e.text).sort(), langs.slice().sort(), e.v);
    for (const l of langs) assert.equal(e.text[l].length, e.text.en.length, `${e.v} ${l}`);
    // a translation that was forgotten and left in English shows as the same line twice
    for (const l of langs) if (l !== 'en') e.text[l].forEach((s, i) => assert.notEqual(s, e.text.en[i], `${e.v} ${l}, line ${i + 1} is the English one`));
  }
});

test('src/notes.json: no entry is ahead of the coming release', () => {
  const list = readNotes(), next = nextVersion(version);
  for (const e of list) if (e.v !== NEXT) assert.ok(versionOrder(e.v, next) < 0, `${e.v} is not published yet: its entry says "${NEXT}"`);
  assert.doesNotThrow(() => pageNotes(version, false, list));
});

test('"next" becomes the number of the release that is built', () => {
  const list = [{ v: NEXT, text: text(['new']) }, { v: '1.2.3', text: text(['older']) }, { v: '1.2.1', text: text(['oldest']) }];
  assert.deepEqual(pageNotes('1.2.3', false, list).map(e => e.v), ['1.2.4', '1.2.3'].slice(0, KEEP), 'a build between releases shows the coming one');
  assert.deepEqual(pageNotes('1.2.4', true, list).map(e => e.v), ['1.2.4', '1.2.3'].slice(0, KEEP), 'a release: its own number');
  assert.equal(pageNotes('1.2.4', true, list).length, KEEP);
  assert.throws(() => pageNotes('1.2.2', false, list), /"next"/, 'an entry numbered by hand ahead of its release');
  assert.equal(nextVersion('0.1.9'), '0.1.10');
  assert.ok(versionOrder('0.1.10', '0.1.9') > 0 && versionOrder('1.0.0', '0.9.9') > 0 && versionOrder('0.1.2', '0.1.2') === 0);
});

test('a release writes its number into the file and leaves the rest as it was', () => {
  const src = JSON.stringify([{ v: NEXT, text: text(['new']) }, { v: '1.2.3', text: text(['older']) }], null, 1);
  withFile(src, f => {
    assert.equal(stampNotes('1.2.4', f), true);
    assert.equal(readFileSync(f, 'utf8'), src.replace(`"v": "${NEXT}"`, '"v": "1.2.4"'));
    assert.deepEqual(readNotes(f).map(e => e.v), ['1.2.4', '1.2.3']);
    assert.equal(stampNotes('1.2.5', f), false, 'a release without notes of its own changes nothing');
  });
  assert.ok(readFileSync(join(root, 'src/notes.json'), 'utf8').includes('"v": "') , 'the file is written the way the stamp looks for');
  const real = readFileSync(join(root, 'src/notes.json'), 'utf8');
  if (readNotes()[0].v === NEXT) assert.ok(real.includes(`"v": "${NEXT}"`), 'the stamp finds the entry of the coming release');
});

test('what is wrong with the file is said', () => {
  const bad = (list, re) => withFile(list, f => assert.throws(() => readNotes(f), re));
  bad([{ v: '1.2.3', text: text(['a']) }, { v: NEXT, text: text(['b']) }], /first entry only/);
  bad([{ v: '1.2.3', text: text(['a']) }, { v: '1.2.4', text: text(['b']) }], /newest release comes first/);
  bad([{ v: 'soon', text: text(['a']) }], /version like 1\.2\.3/);
  bad([{ v: NEXT, text: Object.assign(text(['a']), { ru: undefined }) }], /ru has to have 1 line/);
  bad([{ v: NEXT, text: Object.assign(text(['a', 'b']), { de: ['only one'] }) }], /de has to have 2 line/);
  bad([{ v: NEXT, text: Object.assign(text(['a']), { xx: ['a'] }) }], /"xx" is not a language/);
  bad([{ v: NEXT, text: {} }], /no English lines/);
  // history, older than what the page carries, may lack a language that was added later
  const old = Array.from({ length: KEEP }, (_, i) => ({ v: `2.0.${9 - i}`, text: text(['a']) })).concat({ v: '1.0.0', text: { en: ['a'] } });
  withFile(old, f => assert.equal(readNotes(f).length, KEEP + 1));
});
