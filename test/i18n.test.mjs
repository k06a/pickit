// Every text key used by the UI must exist in English (the fallback) and in Russian;
// every other language file may only use known keys: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLUMNS } from '../tools/dict-store.mjs';
import { LANGS as VOTE_LANGS } from '../tools/dict-vote.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'src/app.js'), 'utf8');
const TEXT = Object.fromEntries(readdirSync(join(root, 'src/i18n')).filter(f => f.endsWith('.json'))
  .map(f => [f.replace('.json', ''), JSON.parse(readFileSync(join(root, 'src/i18n', f), 'utf8'))]));
const themes = JSON.parse(readFileSync(join(root, 'dicts/themes.json'), 'utf8'));

function usedKeys() {
  const keys = new Set(['themes', 'groups']);
  for (const m of app.matchAll(/\bt\('(\w+)'/g)) keys.add(m[1]);
  for (const m of app.matchAll(/\bt\([^()]*\?\s*'(\w+)'\s*:\s*'(\w+)'/g)) { keys.add(m[1]); keys.add(m[2]); }
  for (const m of app.matchAll(/\bpl\([^,]+,\s*'(\w+)'\)/g)) keys.add(m[1]);
  for (const m of app.matchAll(/(?:name|st|rule):\s*'(\w+)'/g)) keys.add(m[1]);
  for (const k of JSON.parse(app.match(/const RARE_NAMES = (\[[^\]]+\]);/)[1].replace(/'/g, '"'))) keys.add(k);
  return [...keys];
}

test('every UI text key exists in English and Russian, with no unused keys', () => {
  const keys = usedKeys(), used = new Set(keys);
  assert.ok(keys.length > 50, 'found the keys in app.js');
  for (const lang of ['en', 'ru']) assert.deepEqual(keys.filter(k => TEXT[lang][k] === undefined), [], `missing in ${lang}`);
  assert.deepEqual(Object.keys(TEXT.en).filter(k => !used.has(k)), [], 'unused keys in en.json');
});

test('the five levels of difficulty have a name in every language', () => {
  const keys = JSON.parse(app.match(/const RARE_NAMES = (\[[^\]]+\]);/)[1].replace(/'/g, '"'));
  assert.equal(keys.length, 5);
  for (const [lang, T] of Object.entries(TEXT)) {
    const names = keys.map(k => T[k]);
    assert.ok(names.every(n => typeof n === 'string' && n.trim()), `the names of the levels in ${lang}`);
    assert.equal(new Set(names).size, 5, `five different names in ${lang}: ${names.join(', ')}`);
    assert.match(String(T.difficulty), /[:：]$/, `"difficulty" of ${lang} ends with a colon`);
  }
});

test('every language names all themes and groups', () => {
  for (const [lang, T] of Object.entries(TEXT)) {
    assert.deepEqual(themes.themes.map(t => t.id).filter(id => !T.themes || !T.themes[id]), [], `themes missing in ${lang}`);
    assert.deepEqual(themes.groups.map(g => g.id).filter(id => !T.groups || !T.groups[id]), [], `groups missing in ${lang}`);
  }
});

test('language files have the same keys and the same {placeholders} as English', () => {
  const en = TEXT.en;
  for (const [lang, T] of Object.entries(TEXT)) {
    if (lang === 'en') continue;
    assert.deepEqual(Object.keys(en).filter(k => T[k] === undefined), [], `missing in ${lang}`);
    assert.deepEqual(Object.keys(T).filter(k => en[k] === undefined), [], `unknown keys in ${lang}`);
    for (const k of Object.keys(en)) {
      if (typeof en[k] !== 'string') continue;
      const want = (en[k].match(/\{\w+\}/g) || []).sort().join();
      const got = (String(T[k]).match(/\{\w+\}/g) || []).sort().join();
      assert.equal(got, want, `placeholders of "${k}" in ${lang}`);
    }
  }
});

test('plural forms: the number goes where a form puts {n}, otherwise in front', () => {
  for (const [lang, T] of Object.entries(TEXT)) {
    for (const [k, v] of Object.entries(T)) {
      if (!k.endsWith('Forms') || typeof v !== 'object') continue;
      const marks = Object.values(v).map(f => String(f).split('{n}').length - 1);
      assert.ok(marks.every(m => m === marks[0] && m <= 1), `${lang}.${k}: {n} at most once, in every form or in none`);
    }
  }
});

test('interface languages and dictionary languages stay in sync', () => {
  const uiList = [...readFileSync(join(root, 'src/i18n.js'), 'utf8').matchAll(/\{\s*id:\s*'(\w+)'/g)].map(m => m[1]);
  assert.equal(new Set(uiList).size, uiList.length, 'no duplicate entries in src/i18n.js');
  assert.deepEqual(uiList.slice().sort(), Object.keys(TEXT).sort(), 'src/i18n.js matches src/i18n/*.json');
  assert.deepEqual(COLUMNS.slice().sort(), Object.keys(TEXT).sort(), 'tools/dict-store.mjs COLUMNS matches src/i18n/*.json');
  assert.deepEqual(['en', 'ru', ...VOTE_LANGS].sort(), Object.keys(TEXT).sort(), 'tools/dict-vote.mjs LANGS matches src/i18n/*.json');
});
