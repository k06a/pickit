// Core of the "Hat" game: pure logic, no DOM.
// Time (now, ms) and randomness (rng) always come from outside, so the core is testable.
// Functions that change the game mutate the passed game object in place.

export const LIMITS = { minPlayers: 2, maxPlayers: 12, maxName: 14, minWords: 5, maxWords: 300, minSec: 5, maxSec: 300, maxExtra: 60 };
export const GUARD_MS = 350; // "Got it" taps sooner than this after a word is shown are ignored (double tap)

// ---------- randomness ----------
export function makeRng(seed) { // mulberry32: deterministic generator for tests and the schedule
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const randInt = (rng, n) => Math.floor(rng() * n);
export function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(rng, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- words ----------
export const wordKey = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я]/g, '');

export function parseDict(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const [ru, en] = line.split('\t');
    if (!ru || !en) continue;
    out.push({ ru: ru.trim(), en: en.trim(), k: wordKey(ru) });
  }
  return out;
}

// All words of the selected "theme.age" cells, without duplicates
export function buildPool(dicts, selected) {
  const seen = new Set(), out = [];
  for (const id of selected) {
    const text = dicts[id];
    if (!text) continue;
    for (const w of parseDict(text)) if (!seen.has(w.k)) { seen.add(w.k); out.push(w); }
  }
  return out;
}

// n words: least recently seen first (recent: keys, oldest to newest)
export function pickWords(pool, n, recent, rng) {
  const rank = new Map(recent.map((k, i) => [k, i + 1]));
  const fresh = shuffle(pool.filter(w => !rank.has(w.k)), rng);
  if (fresh.length >= n) return fresh.slice(0, n);
  const old = shuffle(pool.filter(w => rank.has(w.k)), rng).sort((a, b) => rank.get(a.k) - rank.get(b.k));
  return fresh.concat(old.slice(0, n - fresh.length));
}

export function rememberWords(recent, words, cap = 4000) {
  const keys = new Set(words.map(w => w.k));
  const out = recent.filter(k => !keys.has(k)).concat([...keys]);
  return out.length > cap ? out.slice(out.length - cap) : out;
}

// ---------- pair schedule ----------
// Explainers go strictly around the circle (the phone is passed to the neighbor).
// A round is n turns, all with the same "who to explain to" shift.
// A cycle is n−1 rounds with all shifts 1…n−1 in random order:
// within a cycle everyone explains to everyone exactly once. Then it repeats in a new order.
export function cycleShifts(seed, n, cycle) {
  const shifts = [];
  for (let d = 1; d < n; d++) shifts.push(d);
  return shuffle(shifts, makeRng((seed ^ Math.imul(cycle + 1, 0x9E3779B1)) >>> 0));
}

export function pairFor(game, t) {
  const n = game.players.length;
  const perCycle = n * (n - 1);
  const cycle = Math.floor(t / perCycle);
  const round = Math.floor((t % perCycle) / n);
  const e = (game.start + t) % n;
  const g = (e + cycleShifts(game.seed, n, cycle)[round]) % n;
  return { e, g };
}

// ---------- game ----------
export function newGame({ names, words, explainSec, extraSec, wordLang, seed }) {
  return {
    v: 1,
    seed: seed >>> 0,
    players: names.map((name, id) => ({ id, name })),
    explainSec, extraSec, wordLang,
    words: words.map(w => ({ ru: w.ru, en: w.en, k: w.k })),
    hat: words.map((_, i) => i),
    start: (seed >>> 0) % names.length,
    t: 0,              // turn index in the schedule (skipped turns count too)
    turn: null,
    lastReturned: [],  // words returned to the hat last turn: not drawn right away
    history: [],       // played turns: { no, e, g, res: [{ w, ok }] }
    over: false,
  };
}

export const turnNo = game => game.history.length + 1;
export const mainMs = game => game.explainSec * 1000;
export const extraMs = game => game.extraSec * 1000;

export function elapsed(turn, now) {
  return turn.elapsed + (turn.since != null ? Math.max(0, now - turn.since) : 0);
}

// Turn phase: main (explaining), extra (answers only), over (time is up)
export function phaseOf(game, now) {
  const tr = game.turn;
  const e = elapsed(tr, now), m = mainMs(game), x = extraMs(game);
  if (e < m) return { phase: 'main', left: m - e, total: m };
  if (e < m + x) return { phase: 'extra', left: m + x - e, total: x };
  return { phase: 'over', left: 0, total: x || m };
}

function drawWord(game, now, rng) {
  const avoid = new Set(game.lastReturned);
  let cand = game.hat.filter(i => !avoid.has(i));
  if (!cand.length) cand = game.hat;
  const w = cand[randInt(rng, cand.length)];
  game.hat.splice(game.hat.indexOf(w), 1);
  game.turn.word = w;
  game.turn.shownAt = now;
}

export function startTurn(game, now, rng) {
  if (game.over || game.turn || !game.hat.length) return false;
  const { e, g } = pairFor(game, game.t);
  game.turn = { no: turnNo(game), e, g, word: null, log: [], elapsed: 0, since: now, shownAt: now, paused: false, done: false };
  drawWord(game, now, rng);
  return true;
}

function freeze(turn, now) {
  turn.elapsed = elapsed(turn, now);
  turn.since = null;
}

function finishTurn(game, now) {
  const tr = game.turn;
  freeze(tr, now);
  if (tr.word != null) { tr.log.push({ w: tr.word, ok: false }); tr.word = null; }
  tr.paused = false;
  tr.done = true;
}

// "Got it": in main time, next word; in extra time, the word counts and the turn ends
export function guess(game, now, rng) {
  const tr = game.turn;
  if (!tr || tr.done || tr.paused || tr.word == null) return 'ignored';
  if (now - tr.shownAt < GUARD_MS) return 'ignored';
  const { phase } = phaseOf(game, now);
  if (phase === 'over') return 'ignored';
  tr.log.push({ w: tr.word, ok: true });
  tr.word = null;
  if (phase === 'extra' || !game.hat.length) { finishTurn(game, now); return 'ended'; }
  drawWord(game, now, rng);
  return 'next';
}

// Time is up: "Guessed in time?" yes / no
export function answer(game, ok, now) {
  const tr = game.turn;
  if (!tr || tr.done || tr.word == null) return false;
  if (phaseOf(game, now).phase !== 'over') return false;
  tr.log.push({ w: tr.word, ok: !!ok });
  tr.word = null;
  finishTurn(game, now);
  return true;
}

export function pause(game, now) {
  const tr = game.turn;
  if (!tr || tr.done || tr.paused) return false;
  if (phaseOf(game, now).phase === 'over') return false; // the "in time?" question needs no pause
  freeze(tr, now);
  tr.paused = true;
  return true;
}

export function resume(game, now) {
  const tr = game.turn;
  if (!tr || tr.done || !tr.paused) return false;
  tr.paused = false;
  tr.since = now;
  tr.shownAt = now;
  return true;
}

// "End turn" from pause: the current word goes back to the hat
export function endTurnEarly(game, now) {
  const tr = game.turn;
  if (!tr || tr.done) return false;
  finishTurn(game, now);
  return true;
}

// Correction on the turn summary screen
export function toggleResult(game, i) {
  const tr = game.turn;
  if (!tr || !tr.done || !tr.log[i]) return false;
  tr.log[i].ok = !tr.log[i].ok;
  return true;
}

// How many words the hat will hold after the turn summary is confirmed
export function hatAfterTurn(game) {
  const tr = game.turn;
  return game.hat.length + (tr ? tr.log.filter(r => !r.ok).length + (tr.word != null ? 1 : 0) : 0);
}

export function confirmTurn(game) {
  const tr = game.turn;
  if (!tr || !tr.done) return false;
  const back = tr.log.filter(r => !r.ok).map(r => r.w);
  game.hat.push(...back);
  game.lastReturned = back;
  game.history.push({ no: tr.no, e: tr.e, g: tr.g, res: tr.log.map(r => ({ w: r.w, ok: r.ok })) });
  game.turn = null;
  game.t++;
  if (!game.hat.length) game.over = true;
  return true;
}

export function skipTurn(game) {
  if (game.turn || game.over) return false;
  game.t++;
  return true;
}

// Early finish: the current turn counts as is, the word in hand goes back to the hat
export function endGame(game, now) {
  if (game.turn) {
    if (!game.turn.done) finishTurn(game, now);
    confirmTurn(game);
  }
  game.over = true;
}

// After a page reload, a turn in progress becomes paused
export function restore(game, savedAt) {
  const tr = game.turn;
  if (tr && !tr.done && tr.since != null) {
    tr.elapsed += Math.max(0, savedAt - tr.since);
    tr.since = null;
    // a turn whose time ran out while the page was closed goes straight to the "guessed in time?" question
    tr.paused = tr.elapsed < (game.explainSec + game.extraSec) * 1000;
  }
  return game;
}

// Undo of "Skip turn": possible only while the next turn has not started
export function unskipTurn(game) {
  if (game.turn || game.over || game.t <= 0) return false;
  game.t--;
  return true;
}

// ---------- scores ----------
export function scores(game) {
  const s = game.players.map(p => ({ id: p.id, name: p.name, ex: 0, gu: 0, turns: 0 }));
  for (const h of game.history) {
    const ok = h.res.filter(r => r.ok).length;
    s[h.e].ex += ok;
    s[h.g].gu += ok;
    s[h.e].turns++;
  }
  for (const p of s) p.total = p.ex + p.gu;
  return s;
}

export function ranking(game) {
  const s = scores(game).sort((a, b) => b.total - a.total || b.ex - a.ex || a.id - b.id);
  let place = 0, prev = null;
  s.forEach((p, i) => { if (p.total !== prev) { place = i + 1; prev = p.total; } p.place = place; });
  return s;
}

export const guessedCount = game => game.history.reduce((n, h) => n + h.res.filter(r => r.ok).length, 0);

// ---------- remembered player names ----------
const sameName = (a, b) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

// Names typed in setup go to the front of the memory (most recent first), without duplicates
export function rememberNames(memory, names, cap = 40) {
  const out = [];
  for (const n of names.map(s => s.trim()).filter(Boolean).concat(memory)) if (!out.some(m => sameName(m, n))) out.push(n);
  return out.slice(0, cap);
}

export const forgetName = (memory, name) => memory.filter(m => !sameName(m, name));

export const hasName = (names, name) => names.some(n => sameName(n, name));

// Tapping a name tag: adds the name to the first empty field (or a new row), tapping again removes it
export function toggleName(names, name, min = LIMITS.minPlayers, max = LIMITS.maxPlayers) {
  const out = names.slice();
  const i = out.findIndex(n => sameName(n, name));
  if (i >= 0) {
    if (out.length > min) out.splice(i, 1); else out[i] = '';
    return out;
  }
  const empty = out.findIndex(n => !n.trim());
  if (empty >= 0) out[empty] = name;
  else if (out.length < max) out.push(name);
  return out;
}

// Players of the game: empty rows are ignored once two names are filled in;
// with fewer names every row becomes a player with a default label
export function playerNames(names, label) {
  const filled = names.map(n => n.trim().slice(0, LIMITS.maxName)).filter(Boolean);
  if (filled.length >= LIMITS.minPlayers) return filled;
  return names.map((n, i) => n.trim().slice(0, LIMITS.maxName) || label(i));
}
