// Core tests: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/core.js';

const W = n => Array.from({ length: n }, (_, i) => ({ ru: 'слово' + i, en: 'word' + i, k: 'k' + i }));
const names = n => Array.from({ length: n }, (_, i) => 'P' + i);
const game = (n, words = 10, extra = 10, seed = 42) =>
  C.newGame({ names: names(n), words: W(words), explainSec: 30, extraSec: extra, wordLang: 'both', seed });

test('schedule: per cycle everyone explains to everyone exactly once, explainers rotate in order', () => {
  for (let n = 2; n <= 12; n++) for (const seed of [1, 7, 123456]) {
    const g = game(n, 10, 10, seed);
    const per = n * (n - 1);
    for (let cycle = 0; cycle < 3; cycle++) {
      const pairs = new Set();
      for (let t = cycle * per; t < (cycle + 1) * per; t++) {
        const { e, g: gu } = C.pairFor(g, t);
        assert.notEqual(e, gu);
        assert.equal(e, (g.start + t) % n, 'explainers rotate strictly in order');
        pairs.add(e + '>' + gu);
      }
      assert.equal(pairs.size, per, `n=${n} cycle=${cycle}`);
    }
  }
});

test('schedule: in each round everyone explains once and guesses once', () => {
  for (let n = 2; n <= 12; n++) {
    const g = game(n);
    for (let r = 0; r < 2 * (n - 1); r++) {
      const gs = new Set();
      for (let i = 0; i < n; i++) gs.add(C.pairFor(g, r * n + i).g);
      assert.equal(gs.size, n);
    }
  }
});

test('turn: guessed → next word; double-tap protection', () => {
  const g = game(3, 10);
  const rng = C.makeRng(1);
  C.startTurn(g, 1000, rng);
  assert.equal(C.guess(g, 1100, rng), 'ignored', 'too soon after the word is shown');
  assert.equal(C.guess(g, 1400, rng), 'next');
  assert.equal(C.guess(g, 1500, rng), 'ignored', 'second tap 100 ms later');
  assert.equal(C.guess(g, 1800, rng), 'next');
  assert.equal(g.turn.log.length, 2);
  assert.equal(g.hat.length, 7);
});

test('turn: a guess in extra time counts and ends the turn; after it, only the question', () => {
  const g = game(3, 10, 10);
  const rng = C.makeRng(2);
  C.startTurn(g, 0, rng);
  assert.equal(C.phaseOf(g, 29_999).phase, 'main');
  assert.equal(C.phaseOf(g, 30_000).phase, 'extra');
  assert.equal(C.guess(g, 31_000, rng), 'ended');
  assert.equal(g.turn.done, true);
  assert.deepEqual(g.turn.log.map(r => r.ok), [true]);

  const h = game(3, 10, 10);
  C.startTurn(h, 0, rng);
  assert.equal(C.phaseOf(h, 40_000).phase, 'over');
  assert.equal(C.guess(h, 40_000, rng), 'ignored');
  assert.equal(C.answer(h, false, 40_000), true);
  assert.equal(h.turn.done, true);
  assert.deepEqual(h.turn.log.map(r => r.ok), [false]);
  C.confirmTurn(h);
  assert.equal(h.hat.length, 10, 'unguessed word returned to the hat');
});

test('without extra time, "time is up" comes immediately', () => {
  const g = game(2, 5, 0);
  const rng = C.makeRng(3);
  C.startTurn(g, 0, rng);
  assert.equal(C.phaseOf(g, 30_000).phase, 'over');
  assert.equal(C.answer(g, true, 30_000), true);
  C.confirmTurn(g);
  assert.equal(C.scores(g)[g.history[0].e].ex, 1);
});

test('pause stops the clock, resuming does not eat into it', () => {
  const g = game(3);
  const rng = C.makeRng(4);
  C.startTurn(g, 0, rng);
  C.pause(g, 10_000);
  assert.equal(C.phaseOf(g, 500_000).left, 20_000);
  C.resume(g, 500_000);
  assert.equal(C.phaseOf(g, 505_000).left, 15_000);
  assert.equal(C.guess(g, 500_100, rng), 'ignored', 'protection right after resuming');
});

test('reload mid-turn becomes a pause with the remaining time', () => {
  const g = game(3);
  const rng = C.makeRng(5);
  C.startTurn(g, 0, rng);
  const saved = JSON.parse(JSON.stringify(g));
  C.restore(saved, 12_000);
  assert.equal(saved.turn.paused, true);
  assert.equal(C.phaseOf(saved, 999_999).left, 18_000);
});

test('turn summary: correcting the last mark changes scores and the hat', () => {
  const g = game(3, 10);
  const rng = C.makeRng(6);
  C.startTurn(g, 0, rng);
  C.guess(g, 1000, rng);
  C.guess(g, 2000, rng);
  C.endTurnEarly(g, 3000);
  assert.deepEqual(g.turn.log.map(r => r.ok), [true, true, false]);
  assert.equal(C.hatAfterTurn(g), 8);
  assert.equal(C.toggleResult(g, 2), true);
  assert.deepEqual(g.turn.log.map(r => r.ok), [true, true, true], 'the last word was guessed after all');
  assert.equal(C.hatAfterTurn(g), 7);
  C.toggleResult(g, 2);
  assert.deepEqual(g.turn.log[2], { w: g.turn.log[2].w, ok: false, ms: g.turn.log[2].ms }, '…and back: to the hat, no penalty');
  C.toggleResult(g, 2);
  C.confirmTurn(g);
  const s = C.scores(g);
  assert.equal(s[g.history[0].e].ex, 3);
  assert.equal(s[g.history[0].g].gu, 3);
});

test('turn summary without skipping: only the last word can be corrected', () => {
  const g = game(3, 10);
  const rng = C.makeRng(6);
  assert.equal(C.canFix(g, 0), false, 'no turn, nothing to correct');
  C.startTurn(g, 0, rng);
  C.guess(g, 1000, rng);
  assert.equal(C.canFix(g, 0), false, 'not while the turn goes on');
  C.guess(g, 2000, rng);
  C.endTurnEarly(g, 3000);
  assert.deepEqual([0, 1, 2, 3].map(i => C.canFix(g, i)), [false, false, true, false]);
  const before = JSON.stringify(g);
  assert.equal(C.toggleResult(g, 0), false);
  assert.equal(C.toggleResult(g, 1), false);
  assert.equal(JSON.stringify(g), before, '"Got it" was the only way past these words: their marks stay');
  // a turn corrected by an older version of the game may hold such a word not guessed: it can be put right, once
  g.turn.log[0].ok = false;
  assert.equal(C.canFix(g, 0), true);
  assert.equal(C.toggleResult(g, 0), true);
  assert.equal(g.turn.log[0].ok, true);
  assert.equal(C.canFix(g, 0), false);
});

test('turn summary with skipping: any word goes between guessed and skipped, the last one also to the hat', () => {
  const g = C.newGame({ names: names(3), words: W(10), explainSec: 60, extraSec: 10, seed: 3, skips: true });
  const rng = C.makeRng(2);
  C.startTurn(g, 0, rng);
  C.guess(g, 2000, rng);
  C.skipWord(g, 4000, rng);
  C.guess(g, 6000, rng);
  C.endTurnEarly(g, 8000);
  const marks = () => g.turn.log.map(r => (r.skip ? 's' : r.ok ? '+' : '-')).join('');
  assert.equal(marks(), '+s+-');
  assert.deepEqual([0, 1, 2, 3].map(i => C.canFix(g, i)), [true, true, true, true]);
  C.toggleResult(g, 0);
  assert.equal(marks(), 'ss+-', 'guessed → skipped');
  C.toggleResult(g, 1);
  assert.equal(marks(), 's++-', 'skipped → guessed');
  assert.equal('skip' in g.turn.log[1], false, 'a guessed word carries no trace of the skip');
  assert.equal(g.turn.log[1].ok, true);
  C.toggleResult(g, 2); C.toggleResult(g, 2);
  assert.equal(marks(), 's++-', 'twice is where it was');
  assert.equal(g.turn.log.every(r => !(r.ok && r.skip)), true);
  C.toggleResult(g, 3);
  assert.equal(marks(), 's++s', 'the last word: to the hat → skipped');
  C.toggleResult(g, 3);
  assert.equal(marks(), 's+++', '…→ guessed');
  C.toggleResult(g, 3);
  assert.equal(marks(), 's++-', '…→ to the hat');
  assert.equal(C.hatAfterTurn(g), 8, 'the skipped word and the last one go back');
  const e = g.turn.e, gu = g.turn.g, first = g.turn.log[0].w;
  C.confirmTurn(g);
  assert.ok(g.hat.includes(first), 'a word marked as skipped is back in the hat');
  const sc = C.scores(g);
  assert.equal(sc[e].ex, 1, '2 guessed − 1 skipped');
  assert.equal(sc[e].sk, 1);
  assert.equal(sc[gu].gu, 2);
  assert.deepEqual(C.gameEntry(g, 'x').turns[0].res.map(r => !!r.skip), [true, false, false, false], 'the log keeps the corrected marks');
});

test('turn summary with skipping: a skip that emptied the hat can become a guess, and the game is over', () => {
  const g = C.newGame({ names: names(2), words: W(2), explainSec: 60, extraSec: 10, seed: 1, skips: true });
  const rng = C.makeRng(1);
  C.startTurn(g, 0, rng);
  C.guess(g, 2000, rng);
  assert.equal(C.skipWord(g, 4000, rng), 'ended');
  assert.equal(C.hatAfterTurn(g), 1);
  C.toggleResult(g, 1);
  assert.equal(C.hatAfterTurn(g), 0);
  C.confirmTurn(g);
  assert.equal(g.over, true);
  assert.equal(C.scores(g)[g.history[0].e].ex, 2);
});

test('a word returned to the hat is not drawn first next turn', () => {
  for (let seed = 0; seed < 50; seed++) {
    const g = game(3, 4, 10, seed);
    const rng = C.makeRng(seed);
    C.startTurn(g, 0, rng);
    const first = g.turn.word;
    C.endTurnEarly(g, 1000);
    C.confirmTurn(g);
    C.startTurn(g, 2000, rng);
    assert.notEqual(g.turn.word, first);
  }
});

test('random games: no words are lost, scores add up, the game ends', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const rng = C.makeRng(seed);
    const n = 2 + (seed % 7), total = 5 + (seed % 30);
    const g = game(n, total, seed % 3 === 0 ? 0 : 10, seed);
    let now = 0, guard = 0;
    while (!g.over && guard++ < 2000) {
      if (rng() < 0.05) { C.skipTurn(g); continue; }
      C.startTurn(g, now, rng);
      while (!g.turn.done) {
        now += 200 + Math.floor(rng() * 4000);
        const r = rng();
        if (r < 0.05) { C.pause(g, now); now += 5000; C.resume(g, now); continue; }
        if (r < 0.07) { C.endTurnEarly(g, now); break; }
        if (C.phaseOf(g, now).phase === 'over') C.answer(g, rng() < 0.5, now);
        else C.guess(g, now, rng);
      }
      if (rng() < 0.2 && g.turn.log.length) C.toggleResult(g, Math.floor(rng() * g.turn.log.length)); // refused for some
      const inHand = g.turn.log.length;
      assert.equal(g.hat.length + inHand + C.guessedCount(g), total);
      C.confirmTurn(g);
      assert.equal(g.hat.length + C.guessedCount(g), total);
      if (rng() < 0.01) C.endGame(g, now);
    }
    assert.ok(g.over, 'game is over');
    const s = C.scores(g);
    const ex = s.reduce((a, p) => a + p.ex, 0), gu = s.reduce((a, p) => a + p.gu, 0);
    assert.equal(ex, C.guessedCount(g));
    assert.equal(gu, C.guessedCount(g));
    JSON.parse(JSON.stringify(g));
  }
});

test('ending early counts words guessed in the current turn', () => {
  const g = game(3, 10);
  const rng = C.makeRng(9);
  C.startTurn(g, 0, rng);
  C.guess(g, 1000, rng);
  C.endGame(g, 2000);
  assert.equal(g.over, true);
  assert.equal(C.guessedCount(g), 1);
  assert.equal(g.hat.length, 9);
});

test('word selection: least recently played first', () => {
  const pool = W(20);
  const recent = pool.slice(0, 15).map(w => w.k);
  const got = C.pickWords(pool, 8, recent, C.makeRng(1));
  assert.equal(got.length, 8);
  const fresh = got.filter(w => !recent.includes(w.k));
  assert.equal(fresh.length, 5, 'all five fresh words are taken');
  const old = got.filter(w => recent.includes(w.k)).map(w => recent.indexOf(w.k));
  assert.deepEqual(old.sort((a, b) => a - b), [0, 1, 2], 'the rest are the oldest');
  // duplicate card faces (e.g. two Russian concepts that share one English word) never enter the same hat
  const dupPool = [{ k: 'поклон', f: 'bow' }, { k: 'смычок', f: 'bow' }, { k: 'ключ', f: 'key' }, { k: 'тональность', f: 'key' }, { k: 'кот', f: 'cat' }];
  const dedup = C.pickWords(dupPool, 5, [], C.makeRng(2));
  assert.equal(dedup.length, 3);
  assert.equal(new Set(dedup.map(w => w.f)).size, 3);
});

test('places: tied scores share a place', () => {
  const g = game(3, 4);
  g.history = [{ no: 1, e: 0, g: 1, res: [{ w: 0, ok: true }] }, { no: 2, e: 1, g: 2, res: [{ w: 1, ok: true }] }, { no: 3, e: 2, g: 0, res: [{ w: 2, ok: true }] }];
  const r = C.ranking(g);
  assert.deepEqual(r.map(p => p.place), [1, 1, 1]);
});

test('name memory: most recent first, no case-insensitive duplicates, forget', () => {
  let m = C.rememberNames([], ['Маша', 'Петя', ' ']);
  assert.deepEqual(m, ['Маша', 'Петя']);
  m = C.rememberNames(m, ['петя', 'Оля']);
  assert.deepEqual(m, ['петя', 'Оля', 'Маша']);
  assert.deepEqual(C.forgetName(m, 'МАША'), ['петя', 'Оля']);
  assert.equal(C.rememberNames([], Array.from({ length: 50 }, (_, i) => 'N' + i), 40).length, 40);
});

test('name tags: tap fills the first empty field, tap again removes the name', () => {
  let names = ['', ''];
  names = C.toggleName(names, 'Маша');
  names = C.toggleName(names, 'Петя');
  assert.deepEqual(names, ['Маша', 'Петя']);
  names = C.toggleName(names, 'Оля');
  assert.deepEqual(names, ['Маша', 'Петя', 'Оля'], 'no empty field — a new row');
  names = C.toggleName(names, 'петя');
  assert.deepEqual(names, ['Маша', 'Оля'], 'second tap removes the row');
  names = C.toggleName(names, 'Маша');
  assert.deepEqual(names, ['', 'Оля'], 'at the minimum the field is cleared instead');
  const full = Array.from({ length: 12 }, (_, i) => 'P' + i);
  assert.deepEqual(C.toggleName(full, 'Extra'), full, 'no more than 12 players');
});

test('players of the game: empty rows are dropped once two names are filled', () => {
  const label = i => 'Player ' + (i + 1);
  assert.deepEqual(C.playerNames(['Маша', '', 'Оля', ' '], label), ['Маша', 'Оля']);
  assert.deepEqual(C.playerNames(['Маша', '', ''], label), ['Маша', 'Player 2']);
  assert.deepEqual(C.playerNames(['', ''], label), ['Player 1', 'Player 2']);
  assert.deepEqual(C.playerNames([''], label), ['Player 1', 'Player 2'], 'never fewer than two players');
});

test('reload after the time ran out goes to the question, not to a pause', () => {
  const g = game(3);
  const rng = C.makeRng(11);
  C.startTurn(g, 0, rng);
  const saved = JSON.parse(JSON.stringify(g));
  C.restore(saved, 50_000);
  assert.equal(saved.turn.paused, false);
  assert.equal(C.phaseOf(saved, 999_999).phase, 'over');
  assert.equal(C.answer(saved, true, 999_999), true);
});

test('skip turn can be undone before the next turn starts', () => {
  const g = game(4);
  C.skipTurn(g);
  assert.equal(g.t, 1);
  assert.equal(C.unskipTurn(g), true);
  assert.equal(g.t, 0);
  assert.equal(C.unskipTurn(g), false, 'nothing to undo at the very start');
  C.startTurn(g, 0, C.makeRng(1));
  assert.equal(C.unskipTurn(g), false, 'not while a turn is running');
});

test('every word result records how long it took (pauses excluded)', () => {
  const g = game(3, 10);
  const rng = C.makeRng(21);
  C.startTurn(g, 0, rng);
  C.guess(g, 4000, rng);
  C.pause(g, 5000); C.resume(g, 60_000);
  C.guess(g, 62_000, rng);
  C.endTurnEarly(g, 63_000);
  assert.deepEqual(g.turn.log.map(r => r.ms), [4000, 3000, 1000]);
  C.confirmTurn(g);
  assert.deepEqual(g.history[0].res.map(r => r.ms), [4000, 3000, 1000]);
});

test('hard words: most attempts first', () => {
  const g = game(3, 6);
  g.history = [
    { no: 1, e: 0, g: 1, res: [{ w: 0, ok: false, ms: 9000 }, { w: 1, ok: true, ms: 2000 }] },
    { no: 2, e: 1, g: 2, res: [{ w: 0, ok: false, ms: 8000 }, { w: 2, ok: false, ms: 5000 }] },
    { no: 3, e: 2, g: 0, res: [{ w: 0, ok: true, ms: 3000 }, { w: 2, ok: true, ms: 1000 }] },
  ];
  const h = C.hardWords(g);
  assert.deepEqual(h.map(x => [x.w, x.tries, x.people, x.ok]), [[0, 3, 3, true], [2, 2, 3, true]]);
});

test('stats and Elo: totals add up, ratings move by points per minute, anon players are skipped', () => {
  const g = C.newGame({ names: ['Аня', 'Боря', 'Вика', 'Игрок 4'], words: W(20), explainSec: 60, extraSec: 10, wordLang: 'both', seed: 1 });
  g.players[3].anon = true;
  g.history = [
    { no: 1, e: 0, g: 1, res: [{ w: 0, ok: true }, { w: 1, ok: true }, { w: 2, ok: true }] },
    { no: 2, e: 1, g: 2, res: [{ w: 3, ok: true }] },
    { no: 3, e: 2, g: 0, res: [{ w: 4, ok: false }] },
    { no: 4, e: 3, g: 0, res: [{ w: 5, ok: true }] },
  ];
  const { stats, deltas } = C.addGameToStats(null, g);
  assert.equal(stats.games, 1);
  assert.equal(Object.keys(stats.players).length, 3, 'anon player not tracked');
  assert.equal(stats.players['аня'].ex, 3);
  assert.equal(stats.players['аня'].gu, 1);
  assert.equal(stats.players['боря'].pairs['аня'].w, 3);
  const sum = Object.values(deltas).reduce((a, d) => a + d.after - d.before, 0);
  assert.ok(Math.abs(sum) <= 2, 'Elo is (almost) zero-sum: ' + sum);
  assert.ok(deltas['аня'].after > deltas['вика'].after, 'more points per minute → higher rating');
  const again = C.addGameToStats(stats, g);
  assert.equal(again.stats.games, 2);
  assert.equal(again.stats.players['аня'].games, 2);
  const table = C.playerTable(again.stats);
  assert.equal(table[0].name, 'Боря', 'Боря: 4 points in 2 turns beats Аня: 4 points in 3 turns of the same length');
  const forgotten = C.forgetPlayer(again.stats, 'АНЯ');
  assert.equal(forgotten.players['аня'], undefined);
  assert.equal(forgotten.players['боря'].pairs['аня'], undefined);
});

test('Elo compares points per minute, not points per turn: a short turn is not a lost one', () => {
  const g = C.newGame({ names: ['Аня', 'Боря', 'Вика'], words: W(20), explainSec: 60, extraSec: 0, wordLang: 'both', seed: 1 });
  const turn = (no, e, gu, n, sec) => ({ no, e, g: gu, res: Array.from({ length: n }, (_, i) => ({ w: no * 5 + i, ok: true, ms: sec * 1000 / n })) });
  // Аня and Боря: 4 words in a full minute. Вика explains to Аня as the hat runs out: 2 words in 15 seconds
  g.history = [turn(0, 0, 1, 4, 60), turn(1, 1, 2, 4, 60), turn(2, 2, 0, 2, 15)];
  // points and turns: Аня 6 in 2, Боря 8 in 2, Вика 6 in 2; minutes: Аня 1.25, Боря 2, Вика 1.25
  const { deltas } = C.addGameToStats(null, g);
  assert.ok(deltas['боря'].after < deltas['аня'].after, 'Боря has the most points per turn, and the fewest per minute');
  assert.equal(deltas['аня'].after, deltas['вика'].after, 'the same points in the same time: a draw');
  assert.equal(deltas['аня'].after - 1000, 8, 'a win and a draw: K = 16, +8 and 0');
  // without word times (older saves) every turn counts as the full time, and the order is the one by turns
  g.history = g.history.map(h => Object.assign({}, h, { res: h.res.map(r => ({ w: r.w, ok: r.ok })) }));
  const old = C.addGameToStats(null, g).deltas;
  assert.ok(old['боря'].after > old['аня'].after);
});

test('two-player games do not change ratings', () => {
  const g = C.newGame({ names: ['Аня', 'Боря'], words: W(5), explainSec: 60, extraSec: 10, wordLang: 'both', seed: 1 });
  g.history = [{ no: 1, e: 0, g: 1, res: [{ w: 0, ok: true }] }];
  const { stats, deltas } = C.addGameToStats(null, g);
  assert.deepEqual(deltas, {});
  assert.equal(stats.players['аня'].elo, C.ELO_START);
});

test('player list keeps exactly one empty row at the end', () => {
  assert.deepEqual(C.withTrailingRow([]), ['']);
  assert.deepEqual(C.withTrailingRow(['Маша']), ['Маша', '']);
  assert.deepEqual(C.withTrailingRow(['Маша', '', '']), ['Маша', '']);
  assert.deepEqual(C.withTrailingRow(['Маша', '', 'Оля']), ['Маша', '', 'Оля', '']);
  const full = Array.from({ length: 12 }, (_, i) => 'P' + i);
  assert.deepEqual(C.withTrailingRow(full), full, 'no extra row at the maximum');
});

test('turn time: the words on the card, capped at main + extra time; older saves count the full time', () => {
  const g = { explainSec: 60, extraSec: 10 };
  assert.equal(C.turnSeconds(g, { res: [{ ms: 20000 }, { ms: 15500 }] }), 35.5);
  assert.equal(C.turnSeconds(g, { res: [{ ms: 50000 }, { ms: 90000 }] }), 70, 'the "in time?" question may wait');
  assert.equal(C.turnSeconds(g, { res: [{ w: 1, ok: true }] }), 70, 'no word times → the full turn');
});

test('statistics keep words per minute of every game, as explainer and as guesser', () => {
  const g = C.newGame({ names: ['Аня', 'Боря', 'Вика'], words: W(10), explainSec: 60, extraSec: 10, wordLang: 'both', seed: 1 });
  g.history = [
    { no: 1, e: 0, g: 1, res: [{ w: 0, ok: true, ms: 10000 }, { w: 1, ok: true, ms: 20000 }] },
    { no: 2, e: 1, g: 2, res: [{ w: 2, ok: true, ms: 30000 }, { w: 3, ok: false, ms: 30000 }] },
  ];
  const { stats } = C.addGameToStats(null, g);
  assert.deepEqual(stats.players['аня'].hist, [{ ex: 2, exS: 30, gu: 0, guS: 0 }]);
  assert.deepEqual(stats.players['боря'].hist, [{ ex: 1, exS: 60, gu: 2, guS: 30 }]);
  assert.deepEqual(stats.players['вика'].hist, [{ ex: 0, exS: 0, gu: 1, guS: 60 }]);
  const s = C.speedSeries(stats.players['боря'].hist);
  assert.deepEqual(s, [{ n: 1, ex: 1, gu: 4, exT: 1, guT: 4 }]);
  assert.equal(C.speedSeries(stats.players['аня'].hist)[0].gu, null, 'no guessing turns → no value, not zero');
  let st = stats;
  for (let i = 0; i < C.HIST_MAX + 5; i++) st = C.addGameToStats(st, g).stats;
  assert.equal(st.players['аня'].hist.length, C.HIST_MAX, 'the history is capped');
  assert.equal(st.players['аня'].sp.exS, 30 * (C.HIST_MAX + 6), 'the totals behind the words per minute are not capped');
});

test('rating table: words per minute over all games, whatever the length of the turns', () => {
  const play = (stats, explainSec, history, round = 1) => {
    const g = C.newGame({ names: ['Аня', 'Боря', 'Вика'], words: W(20), explainSec, extraSec: 0, wordLang: 'both', seed: 1, round });
    g.history = history;
    return C.addGameToStats(stats, g).stats;
  };
  const row = (stats, name) => C.playerTable(stats).find(p => p.name === name);
  // a game of 30-second turns, then a game of 2-minute turns: Аня explains 3 words in 30 s, then 6 in 120 s
  let st = play(null, 30, [
    { no: 1, e: 0, g: 1, res: [{ w: 0, ok: true, ms: 10000 }, { w: 1, ok: true, ms: 10000 }, { w: 2, ok: true, ms: 10000 }] },
    { no: 2, e: 1, g: 2, res: [{ w: 3, ok: true, ms: 15000 }, { w: 4, ok: false, ms: 15000 }] },
  ]);
  assert.equal(row(st, 'Аня').exWpm, 6);
  assert.equal(row(st, 'Аня').guWpm, null, 'no guessing turns yet: no value, not zero');
  assert.equal(row(st, 'Боря').best, null, 'half a minute together says too little');
  st = play(st, 120, [
    { no: 1, e: 0, g: 1, res: [0, 1, 2, 3, 4, 5].map(w => ({ w, ok: true, ms: 20000 })) },
    { no: 2, e: 2, g: 1, res: [{ w: 6, ok: true, ms: 60000 }, { w: 7, ok: false, ms: 60000 }] },
  ]);
  assert.equal(row(st, 'Аня').exWpm, 9 / 2.5, '9 words in 150 seconds, not the average of two turns');
  assert.equal(row(st, 'Боря').guWpm, 10 / 4.5, 'guessing: 3 + 6 + 1 words in 30 + 120 + 120 seconds');
  assert.deepEqual(row(st, 'Боря').best, { name: 'Аня', wpm: 9 / 2.5 }, 'the partner with the most words per minute together');
  assert.deepEqual(row(st, 'Вика').best, { name: 'Боря', wpm: 2 / 2.5 }, 'both directions of a pair count: 1 word in 30 s, 1 in 120 s');
  // a turn without word times (an older save) counts as the full time of the turn
  const old = play(null, 60, [{ no: 1, e: 0, g: 1, res: [{ w: 0, ok: true }, { w: 1, ok: true }, { w: 2, ok: true }] }]);
  assert.equal(row(old, 'Аня').exWpm, 3);
  // a round with the words of the game before does not count: known words are quicker
  const again = play(st, 30, [{ no: 1, e: 0, g: 1, res: [0, 1, 2, 3, 4].map(w => ({ w, ok: true, ms: 2000 })) }], 2);
  assert.equal(row(again, 'Аня').exWpm, 9 / 2.5);
  assert.deepEqual(row(again, 'Боря').best, { name: 'Аня', wpm: 9 / 2.5 });
  // players of versions that kept no totals start from their speed history, and go on from there
  const legacy = { v: 1, games: 2, words: 9, players: { 'аня': { name: 'Аня', elo: 1000, games: 2, wins: 0, ex: 9, gu: 0, exTurns: 2, guTurns: 0, pairs: { 'боря': { name: 'Боря', w: 9, t: 2 } }, hist: [{ ex: 3, exS: 30, gu: 0, guS: 0 }, { ex: 6, exS: 120, gu: 0, guS: 0 }] } } };
  assert.equal(row(legacy, 'Аня').exWpm, 9 / 2.5);
  assert.equal(row(legacy, 'Аня').best, null, 'turns of a pair without a time: no speed to show');
  const next = play(legacy, 30, [{ no: 1, e: 0, g: 1, res: [{ w: 0, ok: true, ms: 30000 }] }]);
  assert.equal(row(next, 'Аня').exWpm, 10 / 3);
});

test('speed trend: a trailing average over the last games that had a value', () => {
  const rows = C.speedSeries([
    { ex: 2, exS: 60, gu: 0, guS: 0 }, { ex: 4, exS: 60, gu: 3, guS: 60 }, { ex: 6, exS: 60, gu: 0, guS: 0 },
  ], 2);
  assert.deepEqual(rows.map(r => r.ex), [2, 4, 6]);
  assert.deepEqual(rows.map(r => r.exT), [2, 3, 5]);
  assert.deepEqual(rows.map(r => r.gu), [null, 3, null]);
  assert.deepEqual(rows.map(r => r.guT), [null, 3, null]);
  assert.deepEqual(C.speedSeries(undefined), [], 'players from older versions have no history yet');
});

test('rating moves: the part of the table where places changed, with the places before', () => {
  const T = names => names.map(name => ({ name }));
  assert.deepEqual(C.ratingMoves(T(['A', 'B', 'C']), T(['A', 'B', 'C']), new Set(['a'])), [], 'nobody moved');
  assert.deepEqual(C.ratingMoves(T(['A', 'B', 'C', 'D']), T(['A', 'C', 'B', 'D']), new Set(['b', 'c'])), [
    { name: 'C', place: 2, was: 3, played: true },
    { name: 'B', place: 3, was: 2, played: true },
  ]);
  assert.deepEqual(C.ratingMoves(T(['A', 'B']), T(['N', 'A', 'B']), new Set(['n'])), [
    { name: 'N', place: 1, was: null, played: true },
    { name: 'A', place: 2, was: 1, played: false },
    { name: 'B', place: 3, was: 2, played: false },
  ], 'a newcomer above pushes the others down');
  assert.deepEqual(C.ratingMoves(T(['A', 'B', 'C']), T(['C', 'B', 'A']), new Set(['a', 'c'])).map(r => r.name), ['C', 'B', 'A'],
    'an unchanged place inside the moved part stays for context');
});

test('a finished game reports the moves in the rating table', () => {
  const g = C.newGame({ names: ['Аня', 'Боря', 'Вика'], words: W(10), explainSec: 60, extraSec: 10, wordLang: 'both', seed: 1 });
  g.history = [
    { no: 1, e: 2, g: 0, res: [{ w: 0, ok: true }, { w: 1, ok: true }, { w: 2, ok: true }] },
    { no: 2, e: 0, g: 1, res: [{ w: 3, ok: false }] },
    { no: 3, e: 1, g: 2, res: [{ w: 4, ok: false }] },
  ];
  const first = C.addGameToStats(null, g);
  assert.deepEqual(first.moves.map(r => r.was), [null, null, null], 'everybody is new in the table');
  assert.ok(first.moves.every(r => r.played));
  const order = first.moves.map(r => r.name);
  // a second game where the last one wins everything
  const last = g.players.findIndex(p => p.name === order[2]);
  const others = g.players.map((p, i) => i).filter(i => i !== last);
  g.history = [
    { no: 1, e: last, g: others[0], res: [{ w: 0, ok: true }, { w: 1, ok: true }, { w: 2, ok: true }, { w: 3, ok: true }] },
    { no: 2, e: others[0], g: others[1], res: [{ w: 4, ok: false }] },
    { no: 3, e: others[1], g: last, res: [{ w: 5, ok: true }, { w: 6, ok: true }] },
  ];
  const second = C.addGameToStats(first.stats, g);
  const mover = second.moves.find(r => r.name === order[2]);
  assert.ok(mover && mover.place < mover.was, 'the winner moves up: ' + JSON.stringify(second.moves));
});

test('renaming a player moves the statistics and the partners\' records to the new name', () => {
  const g = C.newGame({ names: ['Аня', 'Боря', 'Вика'], words: W(10), explainSec: 60, extraSec: 10, wordLang: 'both', seed: 1 });
  g.history = [
    { no: 1, e: 0, g: 1, res: [{ w: 0, ok: true, ms: 9000 }] },
    { no: 2, e: 1, g: 0, res: [{ w: 1, ok: true, ms: 9000 }, { w: 2, ok: true, ms: 9000 }] },
    { no: 3, e: 2, g: 0, res: [{ w: 3, ok: false, ms: 9000 }] },
  ];
  const { stats } = C.addGameToStats(null, g);
  const r = C.renamePlayer(stats, 'аня', '  Анна ');
  assert.equal(r.players['аня'], undefined);
  assert.equal(r.players['анна'].name, 'Анна');
  assert.deepEqual(r.players['анна'].hist, stats.players['аня'].hist, 'the history goes along');
  assert.equal(r.players['анна'].elo, stats.players['аня'].elo);
  assert.equal(r.players['боря'].pairs['аня'], undefined);
  assert.equal(r.players['боря'].pairs['анна'].name, 'Анна');
  assert.equal(r.players['боря'].pairs['анна'].w, stats.players['боря'].pairs['аня'].w);
  assert.equal(stats.players['аня'].name, 'Аня', 'the original statistics are not changed');
  assert.equal(C.renamePlayer(stats, 'Аня', 'БОРЯ'), null, 'the name of another player is refused');
  assert.equal(C.renamePlayer(stats, 'Аня', '   '), null, 'an empty name is refused');
  assert.equal(C.renamePlayer(stats, 'Гена', 'Гоша'), null, 'unknown player');
  assert.equal(C.renamePlayer(stats, 'Аня', 'АНЯ').players['аня'].name, 'АНЯ', 'a change of case only');
  assert.equal(C.renamePlayer(stats, 'Аня', 'Анастасия-Александра').players['анастасия-алек'].name.length, C.LIMITS.maxName);
});

test('renaming in lists of names keeps places and other names', () => {
  assert.deepEqual(C.renameInList(['Аня', 'Боря', '', 'аня'], 'АНЯ', 'Анна'), ['Анна', 'Боря', '', 'Анна']);
  assert.deepEqual(C.renameInList(['Боря'], 'Аня', 'Анна'), ['Боря']);
});

// ---------- the analytics log ----------
const logGame = (names, turns, id, extra = {}) => {
  const g = C.newGame({ names, words: W(12), explainSec: 60, extraSec: 10, wordLangs: ['ru', 'en'], seed: id });
  g.id = id;
  names.forEach((n, i) => { if (n.startsWith('#')) g.players[i].anon = true; });
  g.history = turns.map(([e, gu, oks], i) => ({ no: i + 1, e, g: gu, res: oks.map((ok, j) => ({ w: i * 3 + j, ok, ms: 10000 })) }));
  return Object.assign(g, extra);
};

test('a game log entry has a fixed format', () => {
  const g = logGame(['Аня', 'Боря', '#3'], [[0, 1, [true, false]]], 7);
  g.words[0].c = 'nature.7';
  const e = C.gameEntry(g, '2026-11-28T18:03:11.000Z');
  assert.deepEqual(Object.keys(e), ['t', 'v', 'id', 'at', 'explainSec', 'extraSec', 'langs', 'players', 'words', 'turns', 'left', 'mode', 'round', 'skips']);
  assert.equal(e.mode, 'words');
  assert.equal(e.round, 1);
  assert.equal(e.t, 'game');
  assert.equal(e.v, 1);
  assert.equal(e.at, '2026-11-28T18:03:11.000Z');
  assert.deepEqual(e.players, ['Аня', 'Боря', null], 'a player without a name is kept as null');
  assert.deepEqual(e.words[0], { k: g.words[0].k, c: 'nature.7', t: { ru: 'слово0', en: 'word0' } });
  assert.deepEqual(e.turns, [{ e: 0, g: 1, res: [{ w: 0, ok: true, ms: 10000 }, { w: 1, ok: false, ms: 10000 }] }]);
  assert.equal(e.left.length, 12);
  assert.deepEqual(JSON.parse(JSON.stringify(e)), e, 'plain JSON');
});

test('statistics computed from the log equal the statistics added game by game', () => {
  const g1 = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true, true]], [1, 2, [true]], [2, 0, [false]]], 1);
  const g2 = logGame(['Аня', 'Боря', 'Вика'], [[2, 0, [true, true, true]], [0, 1, [false]], [1, 2, [true]]], 2);
  const log = [C.gameEntry(g1, '2026-01-01T10:00:00.000Z'), C.gameEntry(g2, '2026-01-02T10:00:00.000Z')];
  const direct = C.addGameToStats(C.addGameToStats(null, g1).stats, g2).stats;
  assert.deepEqual(C.foldLog(log), direct);
  assert.deepEqual(C.foldLog([]), C.emptyStats());
});

test('a rename in the log moves everything before it; the old name later is a new person', () => {
  const g1 = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true]], [1, 2, [true]], [2, 0, [true]]], 1);
  const g2 = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true]], [1, 2, [false]], [2, 0, [true]]], 2);
  const log = [C.gameEntry(g1, 'a'), { t: 'rename', v: 1, at: 'b', from: 'Аня', to: 'Анна' }, C.gameEntry(g2, 'c')];
  const st = C.foldLog(log);
  assert.equal(st.players['анна'].games, 1);
  assert.equal(st.players['аня'].games, 1, 'the Аня of the second game is somebody new');
  const tl = C.logTimeline(log);
  assert.deepEqual(tl.map(p => p.name), ['Анна', 'Боря', 'Вика', 'Аня'], 'the renamed person keeps her place in the order');
  assert.deepEqual(tl[0].points.map(p => p.n), [1]);
  assert.deepEqual(tl[1].points.map(p => p.n), [1, 2]);
});

test('deleting a player erases her from the whole log, following renames back in time, and nobody else', () => {
  const A = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true]], [1, 2, [true]], [2, 0, [true]]], 1);
  const B = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true, true]], [1, 2, [false]], [2, 0, [true]]], 2);
  const base = { t: 'baseline', v: 1, at: '0', stats: C.addGameToStats(null, A).stats };
  const log = [base, C.gameEntry(A, 'a'), { t: 'rename', v: 1, at: 'b', from: 'Аня', to: 'Анна' }, C.gameEntry(B, 'c')];
  // the first Аня (now Анна) is deleted: her games before and after the rename, the rename, the baseline
  const noAnna = C.forgetInLog(log, 'АННА');
  assert.equal(noAnna.length, 3, 'the rename entry is gone');
  assert.ok(C.isGone(noAnna[1].players[0]) && noAnna[1].players.slice(1).join() === 'Боря,Вика');
  assert.deepEqual(noAnna[2].players, ['Аня', 'Боря', 'Вика'], 'the new Аня stays');
  assert.equal(noAnna[0].stats.players['аня'], undefined);
  assert.ok(!C.playerTable(C.foldLog(noAnna)).some(p => C.isGone(p.name)), 'the stand-in never shows');
  const st = C.foldLog(noAnna);
  assert.equal(st.players['анна'], undefined);
  assert.equal(st.players['аня'].games, 1);
  assert.equal(st.players['боря'].games, 3, 'the others keep all their games');
  // the second Аня is deleted: only the last game loses her
  const noNew = C.forgetInLog(log, 'Аня');
  assert.ok(C.isGone(noNew[3].players[0]));
  assert.deepEqual(noNew[1].players, ['Аня', 'Боря', 'Вика'], 'the first Аня (now Анна) stays');
  assert.equal(noNew.length, 4);
  assert.equal(C.foldLog(noNew).players['анна'].games, 2);
  assert.equal(log[1].players[0], 'Аня', 'the original log is not changed');
});

test('another round: the same words back in the hat, the same players, explained another way', () => {
  const g = logGame(['Аня', 'Боря', '#3'], [[0, 1, [true, true]], [1, 2, [true]], [2, 0, [false, true]]], 5);
  g.hat = [9, 10, 11];
  g.over = true;
  const r = C.replayGame(g, 'gestures', 77);
  assert.equal(r.mode, 'gestures');
  assert.equal(r.round, 2);
  assert.equal(r.words.length, g.words.length);
  assert.equal(r.hat.length, g.words.length, 'every word is back in the hat');
  assert.deepEqual(r.words.map(w => w.k), g.words.map(w => w.k));
  assert.notEqual(r.words[0], g.words[0], 'words are copies');
  assert.deepEqual(r.players.map(p => p.name), ['Аня', 'Боря', '#3']);
  assert.equal(r.players[2].anon, true);
  assert.equal(r.history.length, 0);
  assert.equal(C.pairFor(r, 0).e, 0, 'the one after the last explainer (2) starts');
  assert.equal(C.replayGame(r, 'oneword', 78).round, 3);
});

test('a round with known words counts for the rating but not for the speed history', () => {
  const g1 = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true]], [1, 2, [true]], [2, 0, [true]]], 1);
  const g2 = C.replayGame(g1, 'gestures', 2);
  g2.history = [{ no: 1, e: 0, g: 1, res: [{ w: 0, ok: true, ms: 5000 }] }, { no: 2, e: 1, g: 2, res: [{ w: 1, ok: false, ms: 5000 }] }, { no: 3, e: 2, g: 0, res: [{ w: 2, ok: true, ms: 5000 }] }];
  const s1 = C.addGameToStats(null, g1).stats, s2 = C.addGameToStats(s1, g2).stats;
  assert.equal(s2.players['аня'].games, 2);
  assert.equal(s2.players['аня'].hist.length, 1);
  const log = [C.gameEntry(g1, 'a'), C.gameEntry(g2, 'b')];
  assert.equal(log[1].round, 2);
  assert.deepEqual(C.foldLog(log), s2);
  assert.equal(C.logTimeline(log)[0].points.length, 1);
});

test('deleting a person does not change anybody else\'s rating', () => {
  const g1 = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true, true]], [1, 2, [true]], [2, 0, [false]]], 1);
  const g2 = logGame(['Аня', 'Боря', 'Вика', 'Гена'], [[2, 3, [true, true, true]], [3, 0, [true]], [0, 1, [false]], [1, 2, [true]]], 2);
  const log = [C.gameEntry(g1, 'a'), C.gameEntry(g2, 'b')];
  const before = C.foldLog(log), after = C.foldLog(C.forgetInLog(log, 'Вика'));
  for (const k of ['аня', 'боря', 'гена']) assert.equal(after.players[k].elo, before.players[k].elo, k);
  assert.equal(C.playerTable(after).length, 3);
  assert.ok(!C.logTimeline(C.forgetInLog(log, 'Вика')).some(p => p.key === 'вика'));
});

test('the chart follows a rename of letter case only, and starts with the speed history kept before the log', () => {
  const g1 = logGame(['аня', 'Боря', 'Вика'], [[0, 1, [true]], [1, 2, [true]], [2, 0, [true]]], 1);
  const log = [C.gameEntry(g1, 'a'), { t: 'rename', v: 1, at: 'b', from: 'аня', to: 'Аня' }];
  assert.equal(C.logTimeline(log)[0].name, 'Аня');
  const base = { t: 'baseline', v: 1, at: '0', stats: C.addGameToStats(C.addGameToStats(null, g1).stats, g1).stats };
  const tl = C.logTimeline([base, C.gameEntry(g1, 'c')]);
  const anya = tl.find(p => p.key === 'аня');
  assert.deepEqual(anya.points.map(p => p.n), [1, 2, 3], 'two games from before the log, then the logged one');
});

test('skipping a word: back to the hat, a point off the explainer, nothing for the guesser, averages untouched', () => {
  const g = C.newGame({ names: ['Аня', 'Боря', 'Вика'], words: W(6), explainSec: 60, extraSec: 10, seed: 3, skips: true });
  const rng = C.makeRng(1);
  C.startTurn(g, 0, rng);
  const first = g.turn.word;
  assert.equal(C.skipWord(g, 100, rng), 'ignored', 'not right after the word appeared');
  assert.equal(C.skipWord(g, 2000, rng), 'next');
  assert.equal(g.turn.log[0].skip, true);
  C.guess(g, 4000, rng);
  C.endTurnEarly(g, 5000);
  C.confirmTurn(g);
  assert.ok(g.hat.includes(first), 'the skipped word is back in the hat');
  const sc = C.scores(g), e = g.history[0].e;
  assert.equal(sc[e].ex, 0, '1 guessed − 1 skipped');
  assert.equal(sc[g.history[0].g].gu, 1);
  const st = C.addGameToStats(null, g).stats;
  assert.equal(st.players[C.statKey(g.players[e].name)].ex, 1, 'statistics count guessed words, without the penalty');
  assert.equal(st.players[C.statKey(g.players[e].name)].skips, 1);
  assert.equal(C.gameEntry(g, 'x').turns[0].res[0].skip, true, 'the log keeps the skip');
  const no = C.newGame({ names: ['А', 'Б'], words: W(3), explainSec: 60, extraSec: 10, seed: 1 });
  C.startTurn(no, 0, rng);
  assert.equal(C.skipWord(no, 5000, rng), 'ignored', 'off unless the game allows it');
});

// ---------- estimate of the game length ----------
// statistics with one game per player: { name: [ex words, ex seconds, gu words, gu seconds] }
const statsOf = rows => ({ v: 1, games: 1, words: 0, players: Object.fromEntries(Object.entries(rows).map(([name, [ex, exS, gu, guS]]) =>
  [C.statKey(name), { name, hist: [{ ex, exS, gu, guS }] }])) });

test('estimate: without statistics it is the usual pace, as before', () => {
  for (const [words, sec, pace, n] of [[40, 60, 4, 4], [100, 30, 6, 5], [7, 45, 3, 2], [300, 120, 5.5, 12]]) {
    const turns = C.estimateTurns({ words, explainSec: sec, names: Array(n).fill(null), stats: null, pace });
    assert.equal(turns, Math.ceil(words / (pace * sec / 60)), `${words} words, ${sec} s, pace ${pace}`);
    // names unknown to the statistics count the same as players without a name
    assert.equal(C.estimateTurns({ words, explainSec: sec, names: names(n), stats: statsOf({ Other: [50, 60, 50, 60] }), pace }), turns);
  }
});

test('estimate: player speed is pulled to the usual pace, and to their own after many minutes', () => {
  assert.equal(C.playerPace(null, 'A', 'ex', 4), 4);
  assert.equal(C.playerPace(statsOf({ A: [0, 0, 0, 0] }), 'A', 'gu', 4), 4);
  const few = C.playerPace(statsOf({ A: [10, 60, 0, 0] }), 'A', 'ex', 4); // 10 a minute over one minute
  assert.ok(few > 4 && few < 10);
  assert.ok(Math.abs(few - (10 + 4 * C.PRIOR_MIN) / (1 + C.PRIOR_MIN)) < 1e-9);
  const many = C.playerPace(statsOf({ A: [1000, 6000, 0, 0] }), 'A', 'ex', 4); // 10 a minute over 100 minutes
  assert.ok(many > 9.5 && many < 10);
  // the name is looked up like in the ratings: case and spaces do not matter; the roles are separate
  assert.equal(C.playerPace(statsOf({ Аня: [1000, 6000, 0, 0] }), ' аня ', 'ex', 4), C.playerPace(statsOf({ Аня: [1000, 6000, 0, 0] }), 'Аня', 'ex', 4));
  assert.equal(C.playerPace(statsOf({ A: [1000, 6000, 0, 0] }), 'A', 'gu', 4), 4);
  // every recorded game counts
  const two = { v: 1, players: { a: { name: 'A', hist: [{ ex: 30, exS: 60, gu: 0, guS: 0 }, { ex: 0, exS: 60, gu: 0, guS: 0 }] } } };
  assert.ok(Math.abs(C.playerPace(two, 'A', 'ex', 4) - (30 + 4 * C.PRIOR_MIN) / (2 + C.PRIOR_MIN)) < 1e-9);
});

test('estimate: fast players need fewer turns, slow ones more, and the estimate moves monotonically', () => {
  const base = { words: 60, explainSec: 60, pace: 4 };
  const none = C.estimateTurns({ ...base, names: ['A', 'B', 'C'], stats: null });
  const fast = C.estimateTurns({ ...base, names: ['A', 'B', 'C'], stats: statsOf({ A: [600, 3600, 600, 3600], B: [600, 3600, 600, 3600], C: [600, 3600, 600, 3600] }) });
  const slow = C.estimateTurns({ ...base, names: ['A', 'B', 'C'], stats: statsOf({ A: [60, 3600, 60, 3600], B: [60, 3600, 60, 3600], C: [60, 3600, 60, 3600] }) });
  assert.equal(none, 15);
  assert.ok(fast < none && slow > none, `${fast} < ${none} < ${slow}`);
  // everybody at a well-known 10 a minute: close to 60 / 10 = 6 turns
  assert.ok(fast >= 6 && fast <= 7, String(fast));
  // one fast player among unknown ones helps a little, never more than all of them fast
  const one = C.estimateTurns({ ...base, names: ['A', null, null], stats: statsOf({ A: [600, 3600, 600, 3600] }) });
  assert.ok(one < none && one > fast, `${fast} < ${one} < ${none}`);
  // more words never take fewer turns
  let prev = 0;
  for (let w = 1; w <= 300; w++) {
    const t = C.estimateTurns({ ...base, words: w, names: ['A', 'B', 'C'], stats: statsOf({ A: [600, 3600, 60, 3600], B: [100, 600, 30, 600] }) });
    assert.ok(t >= prev, `${w} words`); prev = t;
  }
});

test('estimate: a turn counts the explainer explaining and the guesser guessing', () => {
  // A explains fast but guesses slowly; B the other way round
  const stats = statsOf({ A: [600, 3600, 60, 3600], B: [600, 3600, 60, 3600] });
  const ab = C.estimateTurns({ words: 100, explainSec: 60, names: ['A', 'B'], stats, pace: 4 });
  const p = x => C.playerPace(stats, x, 'ex', 4), q = x => C.playerPace(stats, x, 'gu', 4);
  const perTurn = Math.sqrt(p('A') * q('B'));
  assert.equal(ab, Math.ceil(100 / perTurn));
});

test('estimate: odd inputs give a sane number, never an endless loop', () => {
  assert.equal(C.estimateTurns({ words: 0, explainSec: 60, names: [null, null], stats: null, pace: 4 }), 0);
  assert.equal(C.estimateTurns({ words: 10, explainSec: 60, names: [null], stats: null, pace: 4 }), 0);
  for (const pace of [0, -3, NaN, undefined, 'x']) {
    const t = C.estimateTurns({ words: 10, explainSec: 60, names: [null, null], stats: null, pace });
    assert.equal(t, 3, `pace ${pace} falls back to 4 a minute`);
  }
  const tiny = C.estimateTurns({ words: 300, explainSec: 5, names: [null, null], stats: statsOf({}), pace: 1 });
  assert.ok(Number.isFinite(tiny) && tiny > 0 && tiny <= 1200, String(tiny));
  const broken = { v: 1, players: { a: { name: 'A', hist: [{}, { ex: 'x' }] } } };
  assert.ok(Number.isFinite(C.estimateTurns({ words: 20, explainSec: 30, names: ['A', 'B'], stats: broken, pace: 4 })));
});

test('"ago": the time of a saved game in the words of the language', () => {
  const now = Date.UTC(2026, 10, 29, 12), min = 60e3, h = 3600e3, d = 86400e3;
  const en = ms => C.ago(now - ms, now, 'en'), ru = ms => C.ago(now - ms, now, 'ru');
  assert.equal(en(0), 'now'); assert.equal(en(30e3), 'now');
  assert.equal(en(2 * min), '2 min. ago'); assert.equal(ru(2 * min), '2 мин. назад');
  assert.equal(en(59 * min), '59 min. ago');
  assert.equal(en(60 * min), '1 hr. ago'); assert.equal(en(5 * h), '5 hr. ago');
  assert.equal(en(24 * h), 'yesterday'); assert.equal(ru(2 * d), 'позавчера'); assert.equal(en(2 * d), '2 days ago');
  assert.equal(en(29 * d), '29 days ago');
  assert.equal(en(31 * d), 'last mo.'); assert.equal(en(100 * d), '3 mo. ago');
  assert.equal(en(400 * d), 'last yr.'); assert.equal(en(800 * d), '2 yr. ago');
  // a clock that went back a little is "now"; nonsense gives nothing
  assert.equal(en(-20e3), 'now');
  assert.equal(en(-10 * min), ''); assert.equal(C.ago(undefined, now, 'en'), ''); assert.equal(C.ago(NaN, now, 'en'), '');
  assert.equal(C.ago(now - 2 * min, now, 'not a language!'), '');
  // every UI language gives something for every step
  for (const lang of ['ar', 'be', 'bn', 'de', 'es', 'fa', 'fil', 'fr', 'hi', 'id', 'it', 'ja', 'ko', 'mr', 'pa', 'pt', 'sw', 'ta', 'te', 'th', 'tr', 'uk', 'ur', 'vi', 'zh', 'yue', 'ha', 'gu', 'yo', 'kn', 'pl', 'ml', 'uz', 'am', 'my']) {
    for (const ms of [0, 2 * min, 3 * h, 2 * d, 60 * d, 800 * d]) assert.ok(C.ago(now - ms, now, lang).length > 0, `${lang} ${ms}`);
  }
});

test('long numbers are grouped the way the language does it, with the usual digits', () => {
  assert.equal(C.fmtNum(2961, 'en'), '2,961');
  assert.equal(C.fmtNum(2961, 'de'), '2.961');
  assert.equal(C.fmtNum(12629, 'ru').replace(/\s/g, ' '), '12 629');
  assert.ok(!/ /.test(C.fmtNum(12629, 'ru')), 'the gap inside a number never breaks the line');
  assert.equal(C.fmtNum(14016, 'fr').replace(/\s/g, ' '), '14 016');
  for (const n of [0, 7, 40, 999, -5]) assert.equal(C.fmtNum(n, 'en'), String(n), 'short numbers stay as they are');
  for (const lang of ['ar', 'fa', 'bn', 'hi', 'mr', 'ur', 'ta', 'te', 'pa', 'th', 'zh', 'ja', 'ko', 'yue', 'ha', 'gu', 'yo', 'kn', 'pl', 'ml', 'uz', 'am', 'my']) {
    const s = C.fmtNum(1234567, lang);
    assert.match(s, /^[0-9][0-9.,\s'’]*[0-9]$/, `${lang}: ${s}`);
    assert.equal(s.replace(/\D/g, ''), '1234567', lang);
  }
  assert.equal(C.fmtNum(2961, 'no such language!'), '2961');
  assert.equal(C.fmtNum(NaN, 'en'), 'NaN'); assert.equal(C.fmtNum('12', 'en'), '12');
});

test('sound: a dead engine is resumed, then replaced', () => {
  assert.equal(C.audioHealth(null), 'rebuild', 'no engine yet');
  assert.equal(C.audioHealth('closed'), 'rebuild');
  // suspended or interrupted (a call, a locked screen): ask once, and if that did not help, make a new one
  for (const state of ['suspended', 'interrupted']) {
    assert.equal(C.audioHealth(state, 0), 'resume', state);
    assert.equal(C.audioHealth(state, 1), 'rebuild', state + ' after a resume that did not help');
  }
  assert.equal(C.audioHealth('running'), 'ok');
  assert.equal(C.audioHealth('running', 3), 'ok', 'it runs again: nothing to do');
});

test('wordMs caps at main + extra time even when the "guessed in time?" question waits', () => {
  const g = game(3, 10, 10); // 30s + 10s = 40s
  const rng = C.makeRng(31);
  C.startTurn(g, 0, rng);
  C.guess(g, 15_000, rng);
  // wait 50 seconds past the 40s turn limit before answering
  assert.equal(C.answer(g, true, 90_000), true);
  assert.deepEqual(g.turn.log.map(r => r.ms), [15_000, 25_000]);
});

test('stats: empty games, 0-score ties and 0-turn bystanders do not skew wins or Elo', () => {
  // 0-turn game does nothing
  const empty = game(3, 10, 10);
  const r0 = C.addGameToStats(null, empty);
  assert.equal(r0.stats.games, 0);
  assert.deepEqual(r0.deltas, {});

  // 0-point game (all 3 played a turn, 0 guessed): no wins awarded
  const zero = C.newGame({ names: ['Аня', 'Боря', 'Вика'], words: W(10), explainSec: 60, extraSec: 0, seed: 1 });
  zero.history = [
    { no: 1, e: 0, g: 1, res: [{ w: 0, ok: false, ms: 60_000 }] },
    { no: 2, e: 1, g: 2, res: [{ w: 1, ok: false, ms: 60_000 }] },
    { no: 3, e: 2, g: 0, res: [{ w: 2, ok: false, ms: 60_000 }] },
  ];
  const rz = C.addGameToStats(null, zero).stats;
  assert.ok(Object.values(rz.players).every(p => p.wins === 0), 'nobody wins with 0 points');

  // 4-player game stopped after 1 turn: 2 bystanders (Вика, Гена) had 0 turns and are untouched
  const early = C.newGame({ names: ['Аня', 'Боря', 'Вика', 'Гена'], words: W(10), explainSec: 60, extraSec: 0, seed: 1 });
  early.history = [{ no: 1, e: 0, g: 1, res: [{ w: 0, ok: true, ms: 30_000 }, { w: 1, ok: false, ms: 30_000 }] }];
  const re = C.addGameToStats(null, early);
  assert.equal(re.stats.players['вика'], undefined, 'bystander with 0 turns is not added');
  assert.equal(re.stats.players['гена'], undefined);
  assert.deepEqual(re.deltas, {}, 'only 2 seats played: cooperative turn does not change Elo');
  assert.equal(re.stats.players['аня'].wins, 0, 'only 2 seats played: no multiplayer win');
});

test('logTimeline skips games where all players were deleted', () => {
  const g1 = logGame(['Вика', 'Гена', 'Дима'], [[0, 1, [true]], [1, 2, [true]], [2, 0, [true]]], 1);
  const g2 = logGame(['Аня', 'Боря', 'Оля'], [[0, 1, [true]], [1, 2, [true]], [2, 0, [true]]], 2);
  let log = [C.gameEntry(g1, 'a'), C.gameEntry(g2, 'b')];
  for (const nm of ['Вика', 'Гена', 'Дима']) log = C.forgetInLog(log, nm, C.GONE + ':' + nm);
  const tl = C.logTimeline(log);
  assert.deepEqual(tl[0].points.map(p => p.n), [1], 'deleted game does not leave a phantom gap before game 1');
});

test('backup: exports and merges logs, names and custom dictionaries without duplicates', () => {
  const g1 = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true, true]], [1, 2, [true]], [2, 0, [false]]], 1);
  const g2 = logGame(['Аня', 'Боря', 'Вика'], [[0, 1, [true]], [1, 2, [true, true]], [2, 0, [true]]], 2);
  const b1 = C.makeBackup({
    log: [C.gameEntry(g1, '2026-01-01T10:00:00.000Z')],
    names: ['Аня', 'Боря', 'Вика'],
    custom: [{ id: 'c1', name: 'Семья', words: ['дача', 'самовар'] }],
    version: '0.1.30',
    at: '2026-01-01T12:00:00.000Z',
  });
  assert.equal(b1.pickit, 1);
  // restoring into an empty phone
  const empty = C.mergeBackup({ log: [], names: [], custom: [] }, b1);
  assert.equal(empty.stats.games, 1);
  assert.deepEqual(empty.names, ['Аня', 'Боря', 'Вика']);
  assert.equal(empty.custom.length, 1);
  // merging a second phone's game + re-importing the same backup is idempotent
  const m1 = C.mergeBackup({ log: [C.gameEntry(g2, '2026-01-02T10:00:00.000Z')], names: ['Гена'], custom: [] }, b1);
  assert.equal(m1.stats.games, 2);
  assert.deepEqual(m1.log.map(e => e.id), [1, 2], 'sorted chronologically');
  const m2 = C.mergeBackup(m1, b1);
  assert.deepEqual(m2.stats, m1.stats, 're-importing the same backup adds no duplicates');
  assert.equal(C.mergeBackup(m1, { notPickit: true }), null, 'invalid files are rejected');
});
