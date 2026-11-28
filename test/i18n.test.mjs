// Every text key used by the UI must exist in Russian and in English: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'src/app.js'), 'utf8');
const TEXT = new Function(readFileSync(join(root, 'src/i18n.js'), 'utf8') + '; return TEXT;')();

function usedKeys() {
  const keys = new Set();
  for (const m of app.matchAll(/\bt\('(\w+)'/g)) keys.add(m[1]);
  for (const m of app.matchAll(/\bt\([^'()]*\?\s*'(\w+)'\s*:\s*'(\w+)'/g)) { keys.add(m[1]); keys.add(m[2]); }
  for (const m of app.matchAll(/\bpl\([^,]+,\s*'(\w+)'\)/g)) keys.add(m[1]);
  return [...keys];
}

test('every UI text key exists in both languages', () => {
  const keys = usedKeys();
  assert.ok(keys.length > 50, 'found the keys in app.js');
  for (const lang of ['ru', 'en']) {
    const missing = keys.filter(k => TEXT[lang][k] === undefined);
    assert.deepEqual(missing, [], `missing in ${lang}`);
  }
});

test('both languages have the same keys', () => {
  const ru = Object.keys(TEXT.ru).sort(), en = Object.keys(TEXT.en).sort();
  assert.deepEqual(ru.filter(k => !en.includes(k)), [], 'only in ru');
  assert.deepEqual(en.filter(k => !ru.includes(k)), [], 'only in en');
});
