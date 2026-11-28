// Animated lists without libraries, by FLIP (First, Last, Invert, Play). Screens are re-rendered as a whole;
// every list item carries a stable key (data-k) and every list a name (data-kl). Before a re-render the
// positions of the keyed items are taken; after it the two sets are compared: items that stayed slide from
// where they were, new items appear, gone items fade out where they were. This file is the pure part — the plan
// and the keys; the DOM part that plays the plan lives in app.js.

// before, after: Map key → { x, y } on the screen. Returns which keys enter, which exit, and how far
// (dx, dy) every kept item has to be moved back to its old place before it slides to the new one.
export function planFlip(before, after, minMove = 0.5) {
  const enter = [], exit = [], move = [];
  for (const [k, a] of after) {
    const b = before.get(k);
    if (!b) { enter.push(k); continue; }
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) >= minMove || Math.abs(dy) >= minMove) move.push({ k, dx, dy });
  }
  for (const k of before.keys()) if (!after.has(k)) exit.push(k);
  return { enter, exit, move };
}

// Stable keys for a list of labels that may repeat or be empty: the label (any case), "#2", "#3" for its
// repeats; an empty label is keyed by its position, except a trailing empty row ("type the next one here"),
// which keeps one key wherever it moves
export function listKeys(labels, prefix, trailing = false) {
  const seen = new Map();
  return labels.map((l, i) => {
    const base = String(l == null ? '' : l).trim().toLocaleLowerCase();
    if (!base) return trailing && i === labels.length - 1 ? `${prefix}:+` : `${prefix}#${i}`;
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return n === 1 ? `${prefix}:${base}` : `${prefix}:${base}#${n}`;
  });
}

// A key is used inside an attribute selector and an attribute value: keep it to safe characters
export const safeKey = k => String(k).replace(/["\\\n\r]/g, '_');
