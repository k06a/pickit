import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planFlip, listKeys, safeKey } from '../src/flip.js';

const M = o => new Map(Object.entries(o));

test('items that stay are moved back by the distance they jumped', () => {
  const p = planFlip(M({ a: { x: 0, y: 0 }, b: { x: 0, y: 50 } }), M({ b: { x: 0, y: 0 }, a: { x: 0, y: 50 } }));
  assert.deepEqual(p.enter, []);
  assert.deepEqual(p.exit, []);
  assert.deepEqual(p.move, [{ k: 'b', dx: 0, dy: 50 }, { k: 'a', dx: 0, dy: -50 }]);
});

test('new items enter, gone items exit, still items do nothing', () => {
  const p = planFlip(M({ a: { x: 0, y: 0 }, b: { x: 0, y: 50 }, c: { x: 0, y: 100 } }), M({ a: { x: 0, y: 0 }, c: { x: 0, y: 50 }, d: { x: 0, y: 100 } }));
  assert.deepEqual(p.enter, ['d']);
  assert.deepEqual(p.exit, ['b']);
  assert.deepEqual(p.move, [{ k: 'c', dx: 0, dy: 50 }]);
});

test('sub-pixel jitter is not a move', () => {
  const p = planFlip(M({ a: { x: 10, y: 10 } }), M({ a: { x: 10.2, y: 9.7 } }));
  assert.deepEqual(p.move, []);
});

test('empty snapshots plan nothing', () => {
  assert.deepEqual(planFlip(new Map(), new Map()), { enter: [], exit: [], move: [] });
});

test('keys: labels, repeats, empty rows by position, one key for the trailing empty row', () => {
  assert.deepEqual(listKeys(['Аня', 'боря', 'АНЯ', '', 'Вика', ''], 'p', true), ['p:аня', 'p:боря', 'p:аня#2', 'p#3', 'p:вика', 'p:+']);
  assert.deepEqual(listKeys(['', ''], 'p', false), ['p#0', 'p#1']);
  assert.deepEqual(listKeys(['  Аня '], 't'), ['t:аня']);
});

test('the trailing row keeps its key when a name is added above it', () => {
  const before = listKeys(['Аня', ''], 'p', true), after = listKeys(['Аня', 'Боря', ''], 'p', true);
  assert.equal(before[1], 'p:+');
  assert.equal(after[2], 'p:+');
  assert.deepEqual(after.filter(k => !before.includes(k)), ['p:боря']);
});

test('keys are safe inside attribute selectors', () => {
  assert.equal(safeKey('t:a"b\\c'), 't:a_b_c');
});
