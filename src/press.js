// A press of a control, recognized the way a button of iOS recognizes it (UIControl). A finger that went down on
// a control has not pressed it yet: the control lights up and waits. While the finger stays on it, it stays lit;
// when the finger leaves it, the light goes out, and comes back if the finger returns. The finger coming up
// decides: on the control it is a press ("touch up inside"), off the control it is nothing ("touch up outside").
// How far the finger travelled in between does not matter. The system may take the touch away at any moment (a
// second finger, a call, the screen scrolling): then it is nothing either.
// This file is the pure part: where the finger is and what follows from it. The page (app.js) feeds it the
// touches, lights the control and takes the press.

// A finger is rarely still, and its middle is often off the edge of a small control while its pad is still on
// it: the control answers this many px beyond its edge. (iOS itself gives a button about 70 pt; here the
// controls stand closer to each other.)
export const PRESS_EDGE = 10;

// The finger went down on a control. rect: { left, top, right, bottom } of the control at that moment, in the
// same coordinates as the touches that follow.
export function pressDown(rect, edge = PRESS_EDGE) {
  return { l: rect.left - edge, t: rect.top - edge, r: rect.right + edge, b: rect.bottom + edge, phase: 'tracking', lit: true, moved: false };
}
const pressOn = (p, x, y) => x >= p.l && x <= p.r && y >= p.t && y <= p.b;

// The finger moved. Returns 'dragExit' when it has just left the control (the light goes out), 'dragEnter' when
// it has just come back (the light comes on), '' when nothing changed
export function pressMove(p, x, y) {
  if (p.phase !== 'tracking') return '';
  p.moved = true;
  const on = pressOn(p, x, y);
  if (on === p.lit) return '';
  p.lit = on;
  return on ? 'dragEnter' : 'dragExit';
}

// The finger came up: 'touchUpInside' is a press, 'touchUpOutside' is not. A touch that was over already gives ''
export function pressUp(p, x, y) {
  if (p.phase !== 'tracking') return '';
  const on = pressOn(p, x, y);
  p.phase = on ? 'pressed' : 'cancelled';
  p.lit = false;
  return on ? 'touchUpInside' : 'touchUpOutside';
}

// The touch was taken away: 'touchCancel', once
export function pressCancel(p) {
  if (p.phase !== 'tracking') return '';
  p.phase = 'cancelled';
  p.lit = false;
  return 'touchCancel';
}
