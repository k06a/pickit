import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valid, norm } from '../tools/dict-vote.mjs';

test('a translation must be one short line in the script of its language', () => {
  assert.ok(valid('hi', 'ज्वालामुखी'));
  assert.ok(!valid('hi', 'volcano'), 'Latin letters are not Hindi');
  assert.ok(valid('de', 'Vulkan'));
  assert.ok(!valid('de', 'вулкан'));
  assert.ok(valid('ja', 'かざん') && valid('ja', '火山') && valid('ja', 'ロボット'));
  assert.ok(!valid('zh', ''));
  assert.ok(!valid('fr', 'volcan\tvolcan'));
  assert.ok(!valid('es', 'x'.repeat(41)));
});

test('agreement ignores case, spacing, Arabic vowel marks and invisible joiners', () => {
  assert.equal(norm(' Vulkan '), norm('vulkan'));
  assert.equal(norm('بُرْكَان'), norm('بركان'));
  assert.equal(norm('کتاب‌خانه'), norm('کتابخانه'));
  assert.notEqual(norm('volcan'), norm('volcán'), 'accents are part of the word');
});

test('"-" marks a word the language has no word for: a valid, final answer; the older "∅" means the same', async () => {
  const { NONE } = await import('../tools/dict-vote.mjs');
  assert.equal(NONE, '-');
  assert.ok(valid('hi', NONE) && valid('de', NONE) && valid('ja', '∅'));
  assert.equal(norm('∅'), norm('-'), 'two translators agree whichever mark they used');
  assert.ok(!valid('hi', '?') && !valid('de', ''), '"?" is not an answer');
});
