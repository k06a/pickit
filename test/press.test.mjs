import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pressDown, pressMove, pressUp, pressCancel, PRESS_EDGE } from '../src/press.js';

// a button 200 × 60 at (100, 500): its middle is (200, 530)
const BTN = { left: 100, top: 500, right: 300, bottom: 560 };
const down = () => pressDown(BTN);

test('touch down lights the control and presses nothing yet', () => {
  const p = down();
  assert.equal(p.phase, 'tracking');
  assert.equal(p.lit, true);
  assert.equal(p.moved, false);
});

test('touch up inside is a press', () => {
  const p = down();
  assert.equal(pressUp(p, 200, 530), 'touchUpInside');
  assert.equal(p.phase, 'pressed');
  assert.equal(p.lit, false);
});

test('a finger that rolls a few pixels on the control still presses it', () => {
  const p = down();
  assert.equal(pressMove(p, 202, 531), '');
  assert.equal(pressMove(p, 203, 533), '');
  assert.equal(p.lit, true);
  assert.equal(p.moved, true);
  assert.equal(pressUp(p, 203, 533), 'touchUpInside');
});

test('how far the finger travels on the control does not matter', () => {
  const p = down();
  for (let x = 110; x <= 290; x += 20) assert.equal(pressMove(p, x, 530), '');
  assert.equal(pressUp(p, 290, 530), 'touchUpInside');
});

test('the finger leaves the control: the light goes out, and touch up outside is not a press', () => {
  const p = down();
  assert.equal(pressMove(p, 200, 520), '');
  assert.equal(pressMove(p, 200, 480), 'dragExit');
  assert.equal(p.lit, false);
  assert.equal(pressMove(p, 200, 440), '', 'further away nothing changes');
  assert.equal(pressUp(p, 200, 440), 'touchUpOutside');
  assert.equal(p.phase, 'cancelled');
});

test('the finger comes back: the light comes on again, and touch up inside is a press', () => {
  const p = down();
  assert.equal(pressMove(p, 200, 440), 'dragExit');
  assert.equal(pressMove(p, 200, 530), 'dragEnter');
  assert.equal(p.lit, true);
  assert.equal(pressUp(p, 200, 530), 'touchUpInside');
});

test('leaving and coming back many times tells of every change once', () => {
  const p = down(), seen = [];
  for (const y of [530, 470, 460, 530, 540, 600, 610, 530]) { const ev = pressMove(p, 200, y); if (ev) seen.push(ev); }
  assert.deepEqual(seen, ['dragExit', 'dragEnter', 'dragExit', 'dragEnter']);
});

test('the control answers a little beyond its edge, on every side, and no further', () => {
  const e = PRESS_EDGE;
  for (const [x, y] of [[100 - e, 530], [300 + e, 530], [200, 500 - e], [200, 560 + e], [100 - e, 500 - e], [300 + e, 560 + e]]) {
    assert.equal(pressUp(down(), x, y), 'touchUpInside', `${x},${y}`);
  }
  for (const [x, y] of [[100 - e - 1, 530], [300 + e + 1, 530], [200, 500 - e - 1], [200, 560 + e + 1]]) {
    assert.equal(pressUp(down(), x, y), 'touchUpOutside', `${x},${y}`);
  }
});

test('the edge can be set: none at all cancels right at the border', () => {
  assert.equal(pressUp(pressDown(BTN, 0), 300, 560), 'touchUpInside');
  assert.equal(pressUp(pressDown(BTN, 0), 301, 530), 'touchUpOutside');
  const p = pressDown(BTN, 0);
  assert.equal(pressMove(p, 200, 499), 'dragExit');
});

test('touch up decides by where the finger came up, not by the last move', () => {
  const p = down();
  assert.equal(pressMove(p, 200, 440), 'dragExit');
  assert.equal(pressUp(p, 200, 530), 'touchUpInside', 'came up on the control without a move in between');
  const q = down();
  assert.equal(pressUp(q, 200, 440), 'touchUpOutside', 'came up off the control without a move in between');
});

test('a touch that is taken away is not a press, and is over', () => {
  const p = down();
  assert.equal(pressCancel(p), 'touchCancel');
  assert.equal(p.phase, 'cancelled');
  assert.equal(p.lit, false);
  assert.equal(pressCancel(p), '', 'told once');
  assert.equal(pressMove(p, 200, 530), '');
  assert.equal(pressUp(p, 200, 530), '');
});

test('a press that is over does not press again', () => {
  const p = down();
  assert.equal(pressUp(p, 200, 530), 'touchUpInside');
  assert.equal(pressUp(p, 200, 530), '');
  assert.equal(pressMove(p, 200, 440), '');
  assert.equal(pressCancel(p), '');
  assert.equal(p.phase, 'pressed');
});
