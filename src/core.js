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

// n words: least recently seen first (recent: keys, oldest to newest); duplicate card faces (w.f) are skipped
export function pickWords(pool, n, recent, rng) {
  const rank = new Map(recent.map((k, i) => [k, i + 1]));
  const fresh = shuffle(pool.filter(w => !rank.has(w.k)), rng);
  const old = shuffle(pool.filter(w => rank.has(w.k)), rng).sort((a, b) => rank.get(a.k) - rank.get(b.k));
  const out = [], faces = new Set();
  for (const w of fresh.concat(old)) {
    if (w.f && faces.has(w.f)) continue;
    if (w.f) faces.add(w.f);
    out.push(w);
    if (out.length >= n) break;
  }
  return out;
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
export function newGame({ names, words, explainSec, extraSec, wordLang, wordLangs, seed, mode, round, skips }) {
  return {
    v: 1,
    seed: seed >>> 0,
    mode: mode || 'words', // how words are explained: 'words' | 'gestures' | 'oneword' | 'drawing'
    round: round || 1,     // 2, 3, …: another round with the same words as the game before
    skips: !!skips,        // a word may be skipped for a point of the explainer
    players: names.map((name, id) => ({ id, name })),
    explainSec, extraSec, wordLang, wordLangs: wordLangs || null,
    words: words.map(w => Object.assign({}, w)), // each word keeps its texts in the card languages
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
  game.turn.wordAt = elapsed(game.turn, now); // turn time when the word appeared, to measure how long it took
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

// How long the current word has been on the card (paused time does not count; capped when time runs out)
function wordMs(game, tr, now) {
  return Math.max(0, Math.round(Math.min(elapsed(tr, now), mainMs(game) + extraMs(game)) - (tr.wordAt || 0)));
}

function finishTurn(game, now) {
  const tr = game.turn;
  freeze(tr, now);
  if (tr.word != null) { tr.log.push({ w: tr.word, ok: false, ms: wordMs(game, tr, now) }); tr.word = null; }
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
  tr.log.push({ w: tr.word, ok: true, ms: wordMs(game, tr, now) });
  tr.word = null;
  if (phase === 'extra' || !game.hat.length) { finishTurn(game, now); return 'ended'; }
  drawWord(game, now, rng);
  return 'next';
}

// Skip (only when the game allows it, only in the main time): the word goes back to the hat, the explainer loses a
// point, the guesser nothing; the next word comes up
export function skipWord(game, now, rng) {
  const tr = game.turn;
  if (!game.skips || !tr || tr.done || tr.paused || tr.word == null) return 'ignored';
  if (now - tr.shownAt < GUARD_MS || phaseOf(game, now).phase !== 'main') return 'ignored';
  tr.log.push({ w: tr.word, ok: false, skip: true, ms: wordMs(game, tr, now) });
  tr.word = null;
  if (!game.hat.length) { finishTurn(game, now); return 'ended'; }
  drawWord(game, now, rng);
  return 'next';
}

// Time is up: "Guessed in time?" yes / no
export function answer(game, ok, now) {
  const tr = game.turn;
  if (!tr || tr.done || tr.word == null) return false;
  if (phaseOf(game, now).phase !== 'over') return false;
  tr.log.push({ w: tr.word, ok: !!ok, ms: wordMs(game, tr, now) });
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

// Correction on the turn summary screen. The last word of a turn is decided by the clock and by the "in time?"
// question, so its mark may always be corrected. A word before it left the card by a button, and without skipping
// "Got it" is the only button there is: such a word is corrected only in a game with skipping.
export function canFix(game, i) {
  const tr = game.turn;
  if (!tr || !tr.done || !tr.log[i]) return false;
  // (a word before the last that is not guessed in a game without skipping can only come from a turn corrected by
  // an older version of the game: it may be put right)
  return i === tr.log.length - 1 || game.skips || !tr.log[i].ok;
}

// The next mark of a word: guessed ↔ skipped for a word before the last; guessed ↔ back to the hat for the last
// one, and in a game with skipping it may be skipped as well: guessed → to the hat → skipped → guessed
export function toggleResult(game, i) {
  if (!canFix(game, i)) return false;
  const tr = game.turn, r = tr.log[i], last = i === tr.log.length - 1;
  if (!r.ok && (r.skip || !game.skips || !last)) { r.ok = true; delete r.skip; }
  else if (r.ok && !(game.skips && !last)) r.ok = false;
  else { r.ok = false; r.skip = true; }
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
  game.history.push({ no: tr.no, e: tr.e, g: tr.g, res: tr.log.map(r => (r.skip ? { w: r.w, ok: false, skip: true, ms: r.ms } : { w: r.w, ok: r.ok, ms: r.ms })) });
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
  const s = game.players.map(p => ({ id: p.id, name: p.name, ex: 0, gu: 0, turns: 0, sk: 0 }));
  for (const h of game.history) {
    const ok = h.res.filter(r => r.ok).length, sk = h.res.filter(r => r.skip).length;
    s[h.e].ex += ok - sk;
    s[h.e].sk += sk;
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

// Another round with the same words: the same players, settings and every word of the game back in the hat,
// explained another way. The first explainer is the one after whoever explained last.
export function replayGame(prev, mode, seed) {
  const g = newGame({
    names: prev.players.map(p => p.name), words: prev.words, explainSec: prev.explainSec, extraSec: prev.extraSec,
    wordLang: prev.wordLang, wordLangs: prev.wordLangs, seed, mode, round: (prev.round || 1) + 1, skips: prev.skips,
  });
  prev.players.forEach((p, i) => { if (p.anon) g.players[i].anon = true; });
  const last = prev.history[prev.history.length - 1];
  if (last) g.start = (last.e + 1) % g.players.length;
  return g;
}

// ---------- how long a game will take ----------
// A player's speed in words per minute of card time, from the statistics, as explainer ('ex') or guesser ('gu').
// Few games say little, so the speed is pulled towards the phone's usual pace by PRIOR_MIN minutes played at
// that pace: with no games it is exactly the usual pace, after many games it is the player's own.
export const PRIOR_MIN = 3;
export function playerPace(stats, name, role, pace) {
  const p = name && stats && stats.players ? stats.players[statKey(name)] : null;
  const sp = speedTotals(p);
  return (sp[role] + pace * PRIOR_MIN) / (sp[role + 'S'] / 60 + PRIOR_MIN);
}

// Expected turns of a game before it starts. names: seating order, null for players without a name (no
// statistics); pace: the usual words per minute. Explainers go around the circle; the guesser of a turn is not
// known in advance, so a turn of explainer e brings the average over the others of the pair speed, the
// geometric mean of e explaining and the guesser guessing. Turns are counted until the expected words run out.
export function estimateTurns({ words, explainSec, names, stats, pace }) {
  const n = names.length, base = Number(pace) > 0 ? Math.max(0.5, +pace) : 4;
  if (!(words > 0) || n < 2) return 0;
  const ex = names.map(nm => playerPace(stats, nm, 'ex', base));
  const gu = names.map(nm => playerPace(stats, nm, 'gu', base));
  const perTurn = ex.map((x, e) => {
    let sum = 0;
    for (let g = 0; g < n; g++) if (g !== e) sum += Math.sqrt(x * gu[g]);
    return Math.max(0.25, sum / (n - 1) * explainSec / 60);
  });
  let left = words, turns = 0;
  while (left > 1e-9 && turns < 10000) { left -= perTurn[turns % n]; turns++; }
  return turns;
}

// ---------- is the sound alive? ----------
// What to do with the sound engine (a Web Audio context), from what it says about itself. On an iPhone a call, a
// locked screen or another app leave it "interrupted" or "suspended"; asking it to resume does not always help,
// and only a new one does. A new one can be made only while the player touches the screen, so this is asked on
// every touch.
//   state: what the engine says ('running', 'suspended', 'interrupted', 'closed'), or null when there is none
//   failed: how many touches in a row have asked it to resume without it running afterwards
// Returns 'ok', 'resume' (ask it to go on) or 'rebuild' (throw it away and make a new one).
export function audioHealth(state, failed = 0) {
  if (!state || state === 'closed') return 'rebuild';
  if (state !== 'running') return failed >= 1 ? 'rebuild' : 'resume';
  return 'ok';
}

// ---------- numbers ----------
// A long number written the way the language groups its digits: 2,961 · 2 961 · 2.961. Numbers under a thousand and
// languages the browser cannot format stay as they are. The digits are always 0–9, like everywhere in the game.
const numberFormats = {};
export function fmtNum(n, lang) {
  if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) < 1000) return String(n);
  try { return (numberFormats[lang] || (numberFormats[lang] = new Intl.NumberFormat(lang + '-u-nu-latn', { maximumFractionDigits: 0 }))).format(n); } catch (e) { return String(n); }
}

// ---------- "2 minutes ago" ----------
// How long ago something happened, in the words of the language (the browser knows them: Intl.RelativeTimeFormat):
// "now", "2 min. ago", "3 hr. ago", "yesterday", "2 days ago", "last month"… An empty string when the time is
// unknown, in the future by more than a minute, or the language cannot be formatted.
export function ago(then, now, lang) {
  const s = (now - then) / 1000;
  if (!Number.isFinite(s) || s < -60) return '';
  let f;
  try { f = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' }); } catch (e) { return ''; }
  if (s < 45) return f.format(0, 'second');
  const steps = [[60, 'minute', 60], [3600, 'hour', 24], [86400, 'day', 30], [2592000, 'month', 12], [31536000, 'year', Infinity]];
  for (const [sec, unit, upTo] of steps) { const n = Math.max(1, Math.round(s / sec)); if (n < upTo) return f.format(-n, unit); }
  return '';
}

// ---------- remembered player names ----------
const sameName = (a, b) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

// Names typed in setup go to the front of the memory (most recent first), without duplicates
export function rememberNames(memory, names, cap = 40) {
  const out = [];
  for (const n of names.map(s => s.trim()).filter(Boolean).concat(memory)) if (!out.some(m => sameName(m, n))) out.push(n);
  return out.slice(0, cap);
}

export const forgetName = (memory, name) => memory.filter(m => !sameName(m, name));

// Replaces a name (in any case) in a list of names, keeping its place; other entries stay as they are
export const renameInList = (names, from, to) => names.map(n => (typeof n === 'string' && n.trim() && sameName(n, from) ? to : n));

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
  // fewer than two names: the missing players get default labels ("Player 2")
  for (let i = filled.length; i < LIMITS.minPlayers; i++) filled.push(label(i));
  return filled;
}

// The player list always ends with one empty row to type the next name into (up to the maximum)
export function withTrailingRow(names, max = LIMITS.maxPlayers) {
  const out = names.slice();
  while (out.length > 1 && !out[out.length - 1].trim() && !out[out.length - 2].trim()) out.pop();
  if ((!out.length || out[out.length - 1].trim()) && out.length < max) out.push('');
  return out;
}

// ---------- hard words of a game ----------
// Words that took the most attempts (turns in which they were on the card) and the most people
export function hardWords(game, limit = 5) {
  const m = new Map();
  for (const h of game.history) for (const r of h.res) {
    if (!m.has(r.w)) m.set(r.w, { w: r.w, tries: 0, people: new Set(), ok: false, ms: 0 });
    const x = m.get(r.w);
    x.tries++;
    x.people.add(h.e); x.people.add(h.g);
    x.ok = x.ok || r.ok;
    x.ms += r.ms || 0;
  }
  return [...m.values()].filter(x => x.tries > 1)
    .sort((a, b) => b.tries - a.tries || b.people.size - a.people.size || b.ms - a.ms)
    .slice(0, limit).map(x => ({ w: x.w, tries: x.tries, people: x.people.size, ok: x.ok, ms: x.ms }));
}

// ---------- player statistics and Elo rating across games ----------
export const ELO_START = 1000;
export const statKey = name => String(name).trim().toLocaleLowerCase();

export function emptyStats() { return { v: 1, games: 0, words: 0, players: {} }; }
export const HIST_MAX = 200; // games kept per player for the speed chart

// How long a played turn lasted, in seconds: the time its words were on the card (pauses excluded), at most
// the main plus the extra time — the "guessed in time?" question may wait for an answer. Turns of older saves
// have no word times and count as the full time.
export function turnSeconds(game, h) {
  const cap = (game.explainSec + game.extraSec) * 1000;
  const ms = h.res.length && h.res.every(r => Number.isFinite(r.ms)) ? h.res.reduce((a, r) => a + r.ms, 0) : cap;
  return Math.min(ms, cap) / 1000;
}

// A player's guessed words and seconds of card time over all games, as explainer and as guesser: what the words
// per minute of the rating table are computed from. Players of versions that did not keep these totals start
// from their speed history.
export function speedTotals(p) {
  const num = v => (Number.isFinite(+v) && +v > 0 ? +v : 0), out = { ex: 0, exS: 0, gu: 0, guS: 0 };
  const add = h => { for (const k of Object.keys(out)) out[k] += num(h && h[k]); };
  if (p && p.sp) add(p.sp); else for (const h of (p && Array.isArray(p.hist) ? p.hist : [])) add(h);
  return out;
}
// Words per minute; null when no time was played
export const perMinute = (words, sec) => (sec > 0 ? words / (sec / 60) : null);
// A pair shows as somebody's best partner after this many seconds of turns together: one short turn says little
export const PAIR_MIN_SEC = 60;

// Adds a finished game to the statistics. Players flagged anon (default "Player N" names) are not tracked.
// Speed is words per minute of card time, never words per turn: turns differ in length (the settings of the
// game, the hat running out). It counts rounds with fresh words only: known words would look like progress.
// Elo: every pair of rated players is a match decided by points per minute of the turns the player took part in
// (explaining + guessing; rounds with known words too: everybody knows them alike), K = 32 / (n − 1).
// Two-player games are cooperative and do not change ratings.
export function addGameToStats(stats, game) {
  const st = stats && stats.v === 1 ? JSON.parse(JSON.stringify(stats)) : emptyStats();
  if (!game || !Array.isArray(game.history) || !game.history.length) return { stats: st, deltas: {}, moves: [] };
  const sc = scores(game);
  const turnsAs = game.players.map(() => ({ ex: 0, gu: 0 }));
  for (const h of game.history) { turnsAs[h.e].ex++; turnsAs[h.g].gu++; }
  const seatsPlayed = game.players.filter(p => turnsAs[p.id].ex + turnsAs[p.id].gu > 0).length;
  const active = game.players.filter(p => !p.anon && turnsAs[p.id].ex + turnsAs[p.id].gu > 0);
  const rank = ranking(game);
  const topPlace = Math.min(...rank.map(p => p.place));
  const topTotal = rank.length ? rank[0].total : 0;
  st.games++;
  st.words += guessedCount(game);
  // seconds and guessed words of this game per player, as explainer and as guesser
  const time = game.players.map(() => ({ ex: 0, exS: 0, gu: 0, guS: 0 }));
  for (const h of game.history) {
    const sec = turnSeconds(game, h), ok = h.res.filter(r => r.ok).length;
    time[h.e].ex += ok; time[h.e].exS += sec;
    time[h.g].gu += ok; time[h.g].guS += sec;
  }
  const before = playerTable(st);
  const fresh = !(game.round > 1);
  for (const p of active) {
    const k = statKey(p.name);
    const s = st.players[k] || (st.players[k] = { name: p.name, elo: ELO_START, games: 0, wins: 0, ex: 0, gu: 0, exTurns: 0, guTurns: 0, pairs: {} });
    const tm = time[p.id];
    s.sp = speedTotals(s);
    if (tm.exS + tm.guS > 0 && fresh) {
      s.hist = (s.hist || []).concat({ ex: tm.ex, exS: Math.round(tm.exS), gu: tm.gu, guS: Math.round(tm.guS) }).slice(-HIST_MAX);
      for (const k of Object.keys(s.sp)) s.sp[k] += tm[k];
    }
    s.name = p.name;
    s.games++;
    s.ex += sc[p.id].ex + sc[p.id].sk; s.gu += sc[p.id].gu; // averages without the skip penalty
    s.skips = (s.skips || 0) + sc[p.id].sk;
    s.exTurns += turnsAs[p.id].ex; s.guTurns += turnsAs[p.id].gu;
    if (topTotal > 0 && rank.find(r => r.id === p.id).place === topPlace && seatsPlayed > 2) s.wins++;
  }
  for (const h of game.history) {
    const a = game.players[h.e], b = game.players[h.g];
    if (a.anon || b.anon) continue;
    const ok = h.res.filter(r => r.ok).length, sec = turnSeconds(game, h);
    for (const [x, y] of [[a, b], [b, a]]) {
      const pairs = st.players[statKey(x.name)].pairs;
      const pk = statKey(y.name);
      const pr = pairs[pk] || (pairs[pk] = { name: y.name, w: 0, t: 0 });
      pr.name = y.name; pr.w += ok; pr.t++;
      if (fresh) { pr.sw = (pr.sw || 0) + ok; pr.s = (pr.s || 0) + sec; } // words and seconds of the timed turns
    }
  }
  const deltas = {};
  const rated = active.filter(p => time[p.id].exS + time[p.id].guS > 0);
  const played = new Set(active.map(p => statKey(p.name)));
  if (rated.length >= 3) {
    const rate = p => perMinute(sc[p.id].ex + sc[p.id].gu, time[p.id].exS + time[p.id].guS) || 0;
    const eloWas = Object.fromEntries(rated.map(p => [statKey(p.name), st.players[statKey(p.name)].elo]));
    const K = 32 / (rated.length - 1);
    for (const p of rated) {
      const kp = statKey(p.name);
      let d = 0;
      for (const q of rated) {
        if (q === p) continue;
        const kq = statKey(q.name);
        const expected = 1 / (1 + Math.pow(10, (eloWas[kq] - eloWas[kp]) / 400));
        const ra = rate(p), rb = rate(q);
        const score = Math.abs(ra - rb) < 1e-9 ? 0.5 : ra > rb ? 1 : 0;
        d += K * (score - expected);
      }
      const after = Math.round(eloWas[kp] + d);
      st.players[kp].elo = after;
      deltas[kp] = { name: p.name, before: eloWas[kp], after };
    }
  }
  return { stats: st, deltas, moves: ratingMoves(before, playerTable(st), played) };
}

// Places in the rating table after a game, for the part of the table where somebody moved: from the highest
// to the lowest changed place. Each row: name, place now, place before (null: new in the table), played or not.
export function ratingMoves(before, after, played) {
  const was = new Map(before.map((p, i) => [statKey(p.name), i + 1]));
  const rows = after.map((p, i) => {
    const k = statKey(p.name);
    return { name: p.name, place: i + 1, was: was.has(k) ? was.get(k) : null, played: !!(played && played.has(k)) };
  });
  const moved = rows.filter(r => r.was !== r.place);
  if (!moved.length) return [];
  return rows.slice(moved[0].place - 1, moved[moved.length - 1].place);
}

// Words per minute of every recorded game, as explainer and as guesser (null: no such turns that game), and a
// trailing average over the last few games that had a value, which shows the progress through the noise
export function speedSeries(hist, win = 5) {
  const wpm = (w, s) => (s > 0 ? w / (s / 60) : null);
  const rows = (hist || []).map((h, i) => ({ n: i + 1, ex: wpm(h.ex, h.exS), gu: wpm(h.gu, h.guS) }));
  for (const key of ['ex', 'gu']) {
    const seen = [];
    for (const r of rows) {
      if (r[key] == null) { r[key + 'T'] = null; continue; }
      seen.push(r[key]);
      const last = seen.slice(-win);
      r[key + 'T'] = last.reduce((a, v) => a + v, 0) / last.length;
    }
  }
  return rows;
}

export function forgetPlayer(stats, name) {
  if (!stats || !stats.players) return stats;
  const st = JSON.parse(JSON.stringify(stats));
  const k = statKey(name);
  delete st.players[k];
  for (const p of Object.values(st.players)) if (p.pairs) delete p.pairs[k];
  return st;
}

// Renames a player in the statistics: the entry moves to the new name and the partners' pair records follow it.
// Returns null when there is no such player, the new name is empty, or it belongs to another player
// (two people would silently merge). A change of letter case only is a rename too.
export function renamePlayer(stats, from, to) {
  const name = isGone(to) ? to : String(to || '').trim().slice(0, LIMITS.maxName);
  if (!stats || !stats.players || !name) return null;
  const a = statKey(from), b = statKey(name);
  if (!stats.players[a] || (a !== b && stats.players[b])) return null;
  const st = JSON.parse(JSON.stringify(stats));
  const p = st.players[a];
  delete st.players[a];
  p.name = name;
  st.players[b] = p;
  for (const q of Object.values(st.players)) {
    if (!q.pairs || !q.pairs[a]) continue;
    const pr = q.pairs[a];
    delete q.pairs[a];
    pr.name = name;
    q.pairs[b] = pr;
  }
  return st;
}

// Rating table for the stats screen: players sorted by Elo, with their words per minute over all games as
// explainer and as guesser (null: no such turns yet) and the best partner, the one with the most words per
// minute of the turns together
export function playerTable(stats) {
  if (!stats || !stats.players) return [];
  return Object.values(stats.players).filter(p => !isGone(p.name)).map(p => {
    const best = Object.values(p.pairs || {}).filter(x => x.s >= PAIR_MIN_SEC && !isGone(x.name)).sort((a, b) => b.sw / b.s - a.sw / a.s)[0] || null;
    const sp = speedTotals(p);
    return {
      name: p.name, elo: p.elo, games: p.games, wins: p.wins,
      exWpm: perMinute(sp.ex, sp.exS), guWpm: perMinute(sp.gu, sp.guS),
      ex: p.ex, gu: p.gu, best: best && { name: best.name, wpm: perMinute(best.sw, best.s) },
    };
  }).sort((a, b) => b.elo - a.elo || b.games - a.games || a.name.localeCompare(b.name));
}

// ---------- analytics: an append-only log of what happened ----------
// The log is the source of truth: ratings, charts and every other number are computed from it, so a new way of
// showing the analytics applies to all past games at once. Entries are only ever appended (deleting a player is
// the one exception, below), and the format of an entry never changes: new fields may be added later, the
// existing ones keep their meaning forever.
//
//   { t: 'game', v: 1, id, at,                 at: when the game ended, ISO 8601 UTC ("2026-11-28T18:03:11.000Z")
//     explainSec, extraSec, langs,             settings: seconds to explain, extra seconds, card languages
//     players: ['Аня', 'Боря', null],          seating order; null = a player without a name (not tracked)
//     words: [{ k, c, t: { ru: 'вулкан', en: 'volcano' } }],   every word put in the hat: key, deck, texts
//     turns: [{ e, g, res: [{ w, ok, ms }] }],                  explainer and guesser (player indexes) and the
//                                              words shown, in order: index in words, guessed, ms on the card
//     left: [w, ...],                           words still in the hat at the end
//     mode, round, skips }                      skips: skipping was allowed (a skipped result has skip: true); how words were explained ('words' | 'gestures' | 'oneword' |
//                                               'drawing'); round 2, 3, … replays the words of the game before
//   { t: 'rename', v: 1, at, from, to }         a player got a new name; earlier entries keep the old one
//   { t: 'baseline', v: 1, at, stats }          statistics of versions before the log, kept once, first
//
// Deleting a player erases them: their name becomes null in every entry from the time they had it (following
// their renames back in time), their renames are dropped and they are removed from the baseline. The other
// players' games stay, so their numbers do not change.
export const LOG_V = 1;

export function gameEntry(game, at) {
  return {
    t: 'game', v: LOG_V, id: game.id != null ? game.id : game.seed, at,
    explainSec: game.explainSec, extraSec: game.extraSec, langs: (game.wordLangs || []).slice(),
    players: game.players.map(p => (p.anon ? null : p.name)),
    words: game.words.map(w => ({ k: w.k, c: w.c || null, t: Object.assign({}, w.t || { ru: w.ru, en: w.en }) })),
    turns: game.history.map(h => ({ e: h.e, g: h.g, res: h.res.map(r => Object.assign({ w: r.w, ok: !!r.ok, ms: Number.isFinite(r.ms) ? r.ms : null }, r.skip ? { skip: true } : {})) })),
    left: game.hat.slice(),
    mode: game.mode || 'words', round: game.round || 1, skips: !!game.skips,
  };
}

// The shape of a game that the statistics code reads, rebuilt from a log entry
export function gameOfEntry(e) {
  return {
    id: e.id, explainSec: e.explainSec, extraSec: e.extraSec, mode: e.mode || 'words', round: e.round || 1,
    players: e.players.map((name, id) => ({ id, name: name || `#${id + 1}`, anon: !name })),
    history: e.turns.map((tr, i) => ({ no: i + 1, e: tr.e, g: tr.g, res: tr.res.map(r => (r.ms == null ? Object.assign({ w: r.w, ok: r.ok }, r.skip ? { skip: true } : {}) : r)) })),
  };
}

// Statistics computed from the log, in order: baseline, games, renames
export function foldLog(log) {
  let st = null;
  for (const e of log || []) {
    if (!e || e.v !== LOG_V) continue;
    if (e.t === 'baseline' && e.stats) st = JSON.parse(JSON.stringify(e.stats));
    else if (e.t === 'game') st = addGameToStats(st, gameOfEntry(e)).stats;
    else if (e.t === 'rename' && st) st = renamePlayer(st, e.from, e.to) || st;
  }
  return st || emptyStats();
}

// A deleted person: their name is replaced by a token nobody can type, so their seat still plays its part in the
// other players' Elo exactly as before, while tables, charts and pair records never show it
export const GONE = '\u0000gone';
export const isGone = name => String(name || '').startsWith(GONE);
// Erases a player (by the name they have now) from the whole log, following their renames back in time.
// "token" names the stand-in (a different one per deletion: two deleted people stay two players)
export function forgetInLog(log, name, token = GONE + ':' + statKey(name)) {
  const names = new Set([statKey(name)]), out = [];
  for (let i = (log || []).length - 1; i >= 0; i--) {
    const e = log[i];
    if (!e || e.v !== LOG_V) { out.push(e); continue; }
    if (e.t === 'rename') {
      const from = statKey(e.from), to = statKey(e.to);
      if (names.has(to)) { names.delete(to); names.add(from); continue; } // our person was called "from" before: drop it
      if (names.has(from)) names.delete(from); // before this rename "from" was somebody else's name
      out.push(e);
    } else if (e.t === 'game') {
      out.push(Object.assign({}, e, { players: e.players.map(p => (p && names.has(statKey(p)) ? token : p)) }));
    } else if (e.t === 'baseline') {
      let st = e.stats;
      for (const n of names) st = renamePlayer(st, n, token) || st; // kept as a stand-in, like in the games
      out.push(Object.assign({}, e, { stats: st }));
    } else out.push(e);
  }
  return out.reverse();
}

// Everybody's games in order, under the names they have now: for the common speed chart.
// Returns [{ name, key, points: [{ n, at, ex, exS, gu, guS }] }] in the order players first appeared;
// n is the number of the game in the whole log (1, 2, ...), counting only games with somebody tracked.
export function logTimeline(log) {
  const people = new Map(), order = []; // order of first appearance stays when somebody is renamed (colours follow people)
  let n = 0;
  for (const e of log || []) {
    if (!e || e.v !== LOG_V) continue;
    if (e.t === 'baseline' && e.stats && e.stats.players) {
      // speed history kept before the log: those games have no dates and come first
      for (const sp of Object.values(e.stats.players)) {
        if (isGone(sp.name) || !(sp.hist || []).length) continue;
        const np = { name: sp.name, key: statKey(sp.name), points: sp.hist.map((h, i) => Object.assign({ n: i + 1, at: null }, h)) };
        people.set(np.key, np); order.push(np);
        n = Math.max(n, sp.hist.length);
      }
      continue;
    }
    if (e.t === 'rename') {
      const p = people.get(statKey(e.from)), same = statKey(e.from) === statKey(e.to);
      if (p && (same || !people.has(statKey(e.to)))) { people.delete(statKey(e.from)); p.name = e.to; p.key = statKey(e.to); people.set(p.key, p); }
      continue;
    }
    if (e.t !== 'game' || !(e.turns && e.turns.length) || !e.players.some(p => p && !isGone(p)) || e.round > 1) continue; // speed: rounds with fresh words only
    const g = gameOfEntry(e), time = e.players.map(() => ({ ex: 0, exS: 0, gu: 0, guS: 0 }));
    for (const h of g.history) {
      const sec = turnSeconds(g, h), ok = h.res.filter(r => r.ok).length;
      time[h.e].ex += ok; time[h.e].exS += sec;
      time[h.g].gu += ok; time[h.g].guS += sec;
    }
    if (!e.players.some((name, i) => name && !isGone(name) && time[i].exS + time[i].guS > 0)) continue;
    n++;
    e.players.forEach((name, i) => {
      if (!name || isGone(name) || !(time[i].exS + time[i].guS > 0)) return;
      const k = statKey(name);
      if (!people.has(k)) { const np = { name, key: k, points: [] }; people.set(k, np); order.push(np); }
      const p = people.get(k);
      p.name = name;
      p.points.push(Object.assign({ n, at: e.at }, time[i]));
    });
  }
  return order.filter(p => !isGone(p.name));
}

// ---------- backup: exporting and restoring statistics, names and custom dictionaries ----------
export function makeBackup({ log, names, custom, version, at }) {
  return {
    pickit: 1,
    version: version || '',
    at: at || new Date().toISOString(),
    log: Array.isArray(log) ? log : [],
    names: Array.isArray(names) ? names.filter(n => typeof n === 'string' && n.trim()) : [],
    custom: Array.isArray(custom) ? custom.filter(d => d && d.id && typeof d.name === 'string' && Array.isArray(d.words) && d.words.length) : [],
  };
}

export function mergeBackup(current, incoming) {
  if (!incoming || typeof incoming !== 'object' || incoming.pickit !== 1 || !Array.isArray(incoming.log)) return null;
  const curLog = Array.isArray(current && current.log) ? current.log : [];
  const seen = new Set(), games = [], rest = [];
  let base = null;
  for (const e of curLog.concat(incoming.log)) {
    if (!e || e.v !== LOG_V) continue;
    if (e.t === 'baseline' && e.stats) { if (!base) base = e; continue; }
    if (e.t === 'game' && Array.isArray(e.players) && Array.isArray(e.turns) && Array.isArray(e.words)) {
      const k = `g:${e.id}|${e.at || ''}`;
      if (!seen.has(k)) { seen.add(k); games.push(e); }
    } else if (e.t === 'rename' && typeof e.from === 'string' && typeof e.to === 'string') {
      const k = `r:${e.at || ''}|${statKey(e.from)}|${statKey(e.to)}`;
      if (!seen.has(k)) { seen.add(k); rest.push(e); }
    }
  }
  const merged = games.concat(rest).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const log = base ? [base, ...merged] : merged;
  const names = rememberNames(Array.isArray(current && current.names) ? current.names : [], Array.isArray(incoming.names) ? incoming.names : []);
  const curCustom = Array.isArray(current && current.custom) ? current.custom : [];
  const haveIds = new Set(curCustom.map(d => String(d.id)));
  const custom = curCustom.slice();
  for (const d of (Array.isArray(incoming.custom) ? incoming.custom : [])) {
    if (!d || !d.id || haveIds.has(String(d.id)) || !Array.isArray(d.words)) continue;
    const words = d.words.filter(w => typeof w === 'string' && w.trim() && w.length <= 30).slice(0, 20000);
    if (!words.length) continue;
    haveIds.add(String(d.id));
    custom.push({ id: String(d.id).slice(0, 24), name: String(d.name || 'dictionary').trim().slice(0, 40) || 'dictionary', words });
  }
  return { log, stats: foldLog(log), names, custom };
}

