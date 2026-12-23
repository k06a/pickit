#!/usr/bin/env node
// End-to-end check of the built index.html in real headless Chrome.
// The page clock is stubbed so turn time can be fast-forwarded instantly.
// Usage: node tools/e2e.mjs [path to Chrome] [--part=<name>]     (all the parts run side by side by default)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBundle, unpackWords, unpackTexts, unpackRarity } from './bundle.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARGS = process.argv.slice(2);
const CHROME = ARGS.find(a => !a.startsWith('--')) || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// The checks are independent parts; each runs in its own Chrome, all at once. "--part=<name>" runs one of them.
const WIDE = 4; // the "nothing is wider than the screen" pass is the longest: it is cut in this many slices
const PARTS = ['game', 'demo', ...Array.from({ length: WIDE }, (_, i) => 'wide' + i), 'frame', 'still', 'slow', 'tenths', 'unpack', 'offline'];
const PART = (ARGS.find(a => a.startsWith('--part=')) || '').slice(7);
if (!PART) {
  const t0 = Date.now();
  const port0 = 9300 + Math.floor(Math.random() * 500);
  const runs = await Promise.all(PARTS.map((part, i) => new Promise(res => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...ARGS, '--part=' + part, '--port=' + (port0 + i)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('close', code => res({ part, out, code }));
  })));
  let passed = 0, failed = 0;
  for (const r of runs) {
    const m = /Checks: (\d+), passed: (\d+), failed: (\d+)/.exec(r.out);
    if (m) { passed += +m[2]; failed += +m[3]; } else failed++; // a part that died without a count is a failure
    process.stdout.write(r.out.replace(/\nChecks: .*\n?$/, '\n') + (m ? '' : `  ✗ the part "${r.part}" did not finish (exit code ${r.code})\n`));
  }
  console.log(`\nChecks: ${passed + failed}, passed: ${passed}, failed: ${failed} (${PARTS.length} parts side by side, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(failed ? 1 : 0);
}
if (!PARTS.includes(PART)) { console.log(`unknown part "${PART}": ${PARTS.join(', ')}`); process.exit(2); }
// every part gets its own debugging port from the parent: two Chromes on one port would read each other's pages
const PORT = +(ARGS.find(a => a.startsWith('--port=')) || '').slice(7) || 9300 + Math.floor(Math.random() * 600);
const profile = mkdtempSync(join(tmpdir(), 'hat-e2e-'));
const chrome = spawn(CHROME, ['--headless=new', '--autoplay-policy=no-user-gesture-required', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

let ws, seq = 0;
const pending = new Map();
const errors = [];
function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => pending.set(id, { res, rej }));
}
async function connect() {
  // a cold Chrome on a build machine may take longer than ten seconds to open its debugging port: a minute, then give up
  for (let i = 0; i < 600 && !ws; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
    } catch (e) { }
    await sleep(100);
  }
  if (!ws) throw new Error(`Chrome did not open its debugging port ${PORT} in a minute`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  };
}
async function js(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
let loaded;
async function open(url) {
  loaded = new Promise(r => { const h = ev => { const m = JSON.parse(ev.data); if (m.method === 'Page.loadEventFired') { ws.removeEventListener('message', h); r(); } }; ws.addEventListener('message', h); });
  await send('Page.navigate', { url });
  await loaded;
  await sleep(150);
}

let passed = 0, failed = 0;
function check(name, ok, info = '') {
  if (ok) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + (info ? ' — ' + info : '')); }
}
const screen = () => js(`document.getElementById('app').dataset.screen`);
// a removed list item fades out for a moment (class flip-out): checks look only at the real elements
const live = sel => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => !e.closest('.flip-out'))`;
const click = async (sel) => { await js(`(() => { const el = ${live(sel)}[0]; if (!el) throw new Error('no element ' + ${JSON.stringify(sel)}); el.click(); })()`); await sleep(40); };
const text = sel => js(`(${live(sel)}[0] || {}).textContent || ''`);
const count = sel => js(`${live(sel)}.length`);
const adv = async ms => { await js(`window.__adv(${ms})`); await sleep(350); };

try {
  await connect();
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const real = Date.now.bind(Date); let off = +(sessionStorage.getItem('off') || 0); Date.now = () => real() + off; window.__adv = ms => { off += ms; sessionStorage.setItem('off', off); }; window.confirm = () => true; })();` });
  const url = 'file://' + join(root, 'index.html');
  if (PART === 'game') {
  await open(url);

  console.log('Start screen and setup');
  check('start screen opened', await screen() === 'start');
  check('"failed to start" placeholder removed', await count('#nojs') === 0);
  const uiLang = async l => { await click('[data-act="open-uilang"]'); await click(`[data-act="set-uilang"][data-v="${l}"]`); };
  await click('[data-act="open-uilang"]');
  check('the language button opens a list with search', await count('#lsearch') === 1 && await count('.lrow') === 47);
  await js(`(() => { const el = document.getElementById('lsearch'); el.value = 'русск'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('search filters the languages', await count('.lrow:not([hidden])') === 1);
  await click('[data-act="set-uilang"][data-v="ru"]');
  check('UI switched to Russian', (await text('.tag')) === 'Вытяни. Объясни. Пойми.' && await count('.sheet') === 0);
  await uiLang('en');
  check('and back to English', (await text('.tag')) === 'Pick it. Get it.');
  await uiLang('ru');
  await click('[data-act="new"]');
  check('players screen', await screen() === 'players');
  check('a new game starts with one empty row marked "+"', await count('.inp') === 1 && (await text('.prow.add i')) === '+');
  const typeName = name => js(`(() => { const all = ${live('.inp')}; const el = all[all.length - 1]; el.value = ${JSON.stringify(name)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const nextOff = () => js(`document.getElementById('next').disabled`);
  check('no players: "next" is off', await nextOff() === true);
  await typeName('Аня');
  check('one player is not enough: "next" stays off and the count says one', await nextOff() === true && /1/.test(await text('#pcount')));
  await click('#next');
  check('…and a tap on it leads nowhere', await screen() === 'players');
  await typeName('Боря');
  check('two players: "next" is on', await nextOff() === false);
  for (const n of ['Вика', 'Гена']) await typeName(n);
  check('typing a name opens the next empty row', await count('.inp') === 5 && await count('.prow.add') === 1);
  await click('[data-act="del-player"][data-i="3"]');
  check('3 players left', await count('.inp') === 4 && (await text('#pcount')).startsWith('3'));
  await js(`(() => { const el = ${live('.inp')}[2]; el.value = 'аня'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('duplicate name disables "Next"', await js(`document.getElementById('next').disabled`) === true);
  await js(`(() => { const el = ${live('.inp')}[2]; el.value = 'Вика'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await click('[data-act="to-dicts"]');
  check('decks screen', await screen() === 'dicts');
  await open(url);
  check('after reload the same setup step comes back with the players', await screen() === 'dicts'
    && await js(`JSON.parse(localStorage.getItem('hat.v1.draft')).names.filter(Boolean).length`) === 3);
  await click('[data-act="clear"]');
  check('cannot proceed without decks', await js(`document.querySelector('[data-v="settings"]').disabled`) === true);
  const firstCell = await js(`document.querySelector('[data-act="cell"]').dataset.id`);
  await click(`[data-act="cell"][data-id="${firstCell}"]`);
  check('deck cell gets selected', await count('.bx.on') === 1);
  check('…and the box of its group is half filled: some of the column, not all of it', await count('[data-act="gcol"].part') === 1
    && await js(`document.querySelector('[data-act="gcol"].part').getAttribute('aria-pressed')`) === 'mixed' && await count('[data-act="gcol"].on') === 0);
  await click('.agecol[data-age="7"]');
  const col6 = await count('.bx.on');
  check('tapping an age selects its column', col6 >= 1);
  await click('[data-act="clear"]');
  const grp = await js(`document.querySelector('[data-act="group"]').dataset.group`);
  await click(`[data-act="group"][data-group="${grp}"]`);
  check('tapping a group header selects its themes', await count('.bx.on') >= 1);
  await click('[data-act="clear"]');
  await click(`[data-act="gcol"][data-group="${grp}"][data-age="10"]`);
  const inGroup = `[...document.querySelectorAll('[data-act="gcol"][data-group="${grp}"]')][0].closest('.grp').querySelectorAll('[data-act="cell"][data-id$=".10"]')`;
  check('a group box selects the column of that group only', await js(`(() => { const mine = [...${inGroup}]; return mine.length > 0 && mine.every(b => b.classList.contains('on')) && document.querySelectorAll('[data-act="cell"].on').length === mine.length; })()`)
    && await count(`[data-act="gcol"].on`) === 1);
  await click(`[data-act="gcol"][data-group="${grp}"][data-age="10"]`);
  check('…and a second tap clears it', await count('.bx.on') === 0);
  await click(`[data-act="gcol"][data-group="${grp}"][data-age="10"]`);
  check('group rows stick under the ages row while scrolling', await js(`(() => { const b = document.querySelector('.dbody'), g = document.querySelectorAll('.gr.gh')[1], h = document.getElementById('agehead'); b.scrollTop = g.getBoundingClientRect().top - h.getBoundingClientRect().bottom + 60; const r = g.getBoundingClientRect(), a = h.getBoundingClientRect(); const ok = Math.abs(r.top - a.bottom) <= 2; b.scrollTop = 0; return ok; })()`));
  check('the table keeps its round top corners', await js(`parseFloat(getComputedStyle(document.querySelector('.gr.gh')).borderTopLeftRadius) >= 12`));
  check('the summary next to "Next" names topics, the oldest age and words, on one line', await count('#dsel .st') === 3 && (await text('#dsel .st:nth-child(2)')).trim().endsWith('10+')
    && await js(`(() => { const el = document.querySelector('#dsel .stats'); return new Set([...el.children].map(c => c.offsetTop)).size === 1 && el.scrollWidth <= el.clientWidth; })()`), await text('#dsel'));
  check('the age header stays on top of the grid', await js(`getComputedStyle(document.getElementById('agehead')).position`) === 'sticky');
  await click('[data-act="go"][data-v="settings"]');
  check('settings screen', await screen() === 'settings');
  check('settings show the consequences', /≈/.test(await text('#cons')));
  check('the turn line carries no marks but the bells', await count('#flow .rib .nt') === 0 && await count('#flow .rib .mk') === 2);

  check('default explain time is 60 s', await count('[data-act="set"][data-k="explain"][data-v="60"].on') === 1);
  check('default extra time is 10 s', await count('[data-act="set"][data-k="extra"][data-v="10"].on') === 1);
  await click('[data-act="set"][data-k="explain"][data-v="30"]');
  await click('[data-act="set"][data-k="words"][data-v="20"]');
  await click('[data-act="custom"][data-k="extra"]');
  await click('[data-act="step"][data-k="extra"][data-d="1"]');
  check('custom extra time: 11 s', (await text('.stepper b')) === '11');
  await click('[data-act="set"][data-k="extra"][data-v="10"]');
  check('settings show how a turn goes: the turn bar with who may speak in each part', await count('#flow .rib') === 1 && await count('#flow .fc') === 2);
  await click('[data-act="set"][data-k="extra"][data-v="0"]');
  check('no extra time → the orange part disappears', await count('#flow .fc') === 1 && await count('#flow .rib .o') === 0);
  check('card languages: Russian and English selected', await count('.chip.lc.on') === 2);
  await click('[data-act="open-wordlang"]');
  check('"+" opens the language list to pin', await count('.sheet .lrow.chk') === 47);
  await click('.sheet [data-act="sheet-close"]');
  await click('[data-act="set"][data-k="extra"][data-v="10"]');
  await click('[data-act="start-game"]');
  check('game started: phone handoff screen', await screen() === 'handoff');
  check('20 words in the hat, as 20 paper slips', (await text('.stage svg text')) === '20' && await count('.stage svg rect') === 20);
  check('handoff shows how the turn goes, like the settings', await count('.handoff .fc') === 2);
  await click('[data-act="back-setup"]');
  check('before the first turn "back" returns to the settings at once', await screen() === 'settings');
  await click('[data-act="start-game"]');
  check('handoff shows who explains and who answers on both sides of the hat',
    (await text('.role.ex .st')) === 'Вытяни. Объясни.' && (await text('.role.gu .st')) === 'Пойми.' && (await text('.role.gu .nm')) !== (await text('.role.ex .nm')));

  console.log('Turn: main time, double tap, extra time');
  await click('[data-act="start-turn"]');
  check('turn in progress', await screen() === 'turn');
  check('"Explain!" banner', (await text('.band-t')).includes('ОБЪЯСНЯЙ'));
  check('word shown in two languages', await count('.lang .word') === 2);
  const fs = await js(`[...document.querySelectorAll('.lang .word')].map(e => e.style.fontSize)`);
  check('both words have the same size', fs[0] === fs[1], JSON.stringify(fs));
  check('large word font (≥ 24px even for long words)', parseFloat(fs[0]) >= 24, fs[0]);
  check('no "Skip" button', await count('[data-act="skip"]') === 0);
  const w1 = await text('.lang .word');
  const cur0 = parseFloat(await js(`document.getElementById('cur').style.left`));
  await adv(1000);
  check('the ribbon cursor moves', parseFloat(await js(`document.getElementById('cur').style.left`)) > cur0);
  await click('[data-act="guess"]');
  await click('[data-act="guess"]');
  check('double tap counted one word', (await text('.meta')).includes('1'));
  check('new word after "Got it"', (await text('.lang .word')) !== w1);
  await adv(30_000);
  check('signal: "answer only" screen', await js(`document.querySelector('.scr').classList.contains('t-orange')`));
  check('explainer 🤐 is silent', (await text('.role.no .st')).includes('не говорит'));
  check('the button says what happens: the turn ends', (await text('[data-act="guess"] small')).includes('ход окончен'));
  await click('[data-act="guess"]');
  check('guessed in extra time → turn summary', await screen() === 'summary');
  check('2 words in the summary', await count('.row') === 2);
  check('without skipping only the last word answers to a tap: the first is plain text, and the hint says so', await count('[data-act="toggle"]') === 1 && await count('.row.fixed') === 1
    && await js(`document.querySelector('.list').firstElementChild.matches('div.row.fixed')`) && (await text('.fnote')).includes('последнее'), await text('.fnote'));
  await click('[data-act="toggle"][data-i="1"]');
  check('the last mark can be corrected', (await text('.role.pts .st')).trim() === '+1' && (await text('[data-act="toggle"] .pill')).includes('в шляпу'));
  await click('[data-act="toggle"][data-i="1"]');
  check('…and back', (await text('.role.pts .st')).trim() === '+2' && (await text('[data-act="toggle"] .pill')).includes('угадано'));
  check('no overall leaderboard in the summary', await count('.table') === 0);
  check('the summary does not say who is next (the screen may show the last word)', await count('.round') === 0 && !(await text('.foot')).includes('ПЕРЕДАТЬ'));
  check('…its button says it ends the turn', (await text('[data-act="confirm"]')).includes('ЗАКОНЧИТЬ ХОД'));
  await click('[data-act="confirm"]');
  check('next turn', await screen() === 'handoff' && (await text('.tt b')).includes('2'));

  console.log('Time is up: "Guessed in time?" prompt');
  await click('[data-act="start-turn"]');
  await adv(41_000);
  check('red "time is up" screen', await js(`document.querySelector('.scr').classList.contains('t-red')`));
  check('both 🤐', await count('.role.no') === 2);
  await click('[data-act="answer"][data-v="0"]');
  check('"No" → word back to the hat', (await text('.pill')).includes('шляпу'));
  await click('[data-act="confirm"]');

  console.log('Pause and reload mid-turn');
  await click('[data-act="start-turn"]');
  await adv(5000);
  await click('[data-act="pause"]');
  check('pause: word hidden', await count('.wordcard.closed') === 1);
  const pausedClock = await text('#clock');
  await adv(100_000);
  check('clock stops while paused', /^0:2[0-5]/.test(pausedClock) && (await text('#clock')) === pausedClock, await text('#clock'));
  await click('[data-act="end-game"]');
  check('ending the game asks in the app, not in a system dialog', await count('.sheet [data-act="end-yes"]') === 1);
  await click('.sheet [data-act="sheet-close"]');
  check('…and "back to game" keeps the pause', await count('.wordcard.closed') === 1 && await count('.sheet') === 0);
  await click('[data-act="resume"]');
  await adv(1000);
  await click('[data-act="guess"]');
  await open(url);
  check('after reload the same turn comes back, paused', await screen() === 'turn' && await count('.wordcard.closed') === 1);
  await click('[data-act="ask-leave"]');
  check('the main menu from a paused turn asks first', await screen() === 'turn' && (await text('.sheet h3')).includes('меню') && await count('[data-act="leave-yes"]') === 1);
  await click('[data-act="sheet-close"]');
  check('…"back to the game" stays on the paused turn', await screen() === 'turn' && await count('.sheet') === 0 && await count('.wordcard.closed') === 1);
  await click('[data-act="ask-leave"]');
  await click('[data-act="leave-yes"]');
  check('the home screen offers "Continue"', await screen() === 'start' && await count('[data-act="continue"]') === 1);
  check('…and says when the game was saved', /сейчас|назад/.test(await text('[data-act="continue"] small')), await text('[data-act="continue"] small'));
  await click('[data-act="continue"]');
  check('continue: turn is paused', await count('.wordcard.closed') === 1);
  await click('[data-act="end-turn"]');
  check('"End turn" → summary', await screen() === 'summary');
  check('words guessed before reload are kept', await count('.pill.ok') === 1);
  await click('[data-act="confirm"]');

  console.log('Skipping a turn and playing until the hat is empty');
  const before = await text('.role.ex .nm');
  await click('[data-act="skip-turn"]');
  check('skipping a turn passes the phone on', (await text('.role.ex .nm')) !== before);
  check('a skipped turn can be undone', (await text('.toast')).includes(before));
  await click('[data-act="unskip"]');
  check('undo gives the phone back', (await text('.role.ex .nm')) === before && await count('.toast') === 0);
  await click('[data-act="back-setup"]');
  check('"back" during a game asks: pause or stop', await count('.sheet [data-act="pause-game"]') === 1 && await count('.sheet [data-act="stop-game"]') === 1);
  await click('.sheet [data-act="sheet-close"]');
  check('…and "back to game" keeps playing', await screen() === 'handoff' && await count('.sheet') === 0);
  await click('[data-act="skip-turn"]');
  let guard = 0;
  while (await screen() !== 'results' && guard++ < 200) {
    const s = await screen();
    if (s === 'handoff') await click('[data-act="start-turn"]');
    else if (s === 'turn') {
      if (await count('[data-act="answer"]')) await click('[data-act="answer"][data-v="1"]');
      else { await adv(400); await click('[data-act="guess"]'); }
    } else if (s === 'summary') await click('[data-act="confirm"]');
    else break;
  }
  check('hat is empty → results', await screen() === 'results');
  const sums = await js(`[...document.querySelectorAll('.tr:not(.h)')].map(r => [...r.querySelectorAll(':scope > span, :scope > strong')].map(e => +e.textContent))`);
  const ex = sums.reduce((a, r) => a + r[0], 0), gu = sums.reduce((a, r) => a + r[1], 0);
  check('explaining points = guessing points = 20', ex === 20 && gu === 20, `${ex}/${gu}`);
  check('3 players in the table', sums.length === 3);
  check('turns are shown under the names', await count('.tr .turns') === 3);
  check('medals instead of place numbers', (await js(`document.querySelector('.tr:not(.h) .md').textContent`)) === '\u{1F947}');
  check('confetti runs on the results screen', await js(`getComputedStyle(document.getElementById('confetti')).display`) === 'block');
  check('results show places in the player ratings, not rating numbers', (await text('#moves h4')).includes('Места в рейтинге')
    && await count('#moves .mv') === 3 && await count('#moves .ch.new') === 3 && !/\d{3,}/.test(await text('#moves')));
  await click('#moves [data-act="open-ratings"]');
  check('ratings open from the results', await screen() === 'ratings' && await count('.pcard') === 3);
  check('a player\'s card counts words per minute, never words per turn', (await js(`[...document.querySelectorAll('.pcard')].every(c => /\\d · слов в минуту/.test(c.textContent) && !c.textContent.includes('за ход'))`)) === true);
  check('one words-per-minute chart for everybody, a tag per person', await count('#tchart svg') === 1 && await count('#tchart .ptag.on') === 3
    && await count('#tchart .dt') === 3 && (await text('.tc-r')).includes('слов в минуту'));
  await click('#tchart .ptag');
  check('a tag hides that person\'s dots and line, and stays off', await count('#tchart .dt') === 2 && await count('#tchart .ptag.on') === 2
    && await js(`JSON.parse(localStorage.getItem('hat.v1.ui')).chart.off.length`) === 1);
  await click('#tchart .ptag:not(.on)');
  await click('[data-act="chart-mode"][data-v="gu"]');
  check('the switch shows guessing instead of explaining', await count('[data-act="chart-mode"][data-v="gu"].on') === 1 && await count('#tchart .dt') === 3);
  await click('[data-act="chart-mode"][data-v="ex"]');
  check('the game goes into the append-only log with its date, words and turns', await js(`(() => { const l = JSON.parse(localStorage.getItem('hat.v1.log')); const g = l.filter(e => e.t === 'game'); return g.length === 1 && /^\\d{4}-\\d\\d-\\d\\dT/.test(g[0].at) && g[0].words.length === 20 && g[0].turns.length > 0 && g[0].v === 1; })()`));
  const tapChart = async () => {
    const r = await js(`(() => { const b = document.querySelector('#tchart svg').getBoundingClientRect(); return { x: b.x + b.width * 0.1, y: b.y + b.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
  };
  const setRn = v => js(`(() => { const el = document.getElementById('rn'); el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await click('[data-act="rename"][data-n="Аня"]');
  check('✏️ turns the name into a field', await js(`document.getElementById('rn').value`) === 'Аня' && await js(`document.activeElement.id`) === 'rn');
  await setRn('боря');
  await click('[data-act="rename-ok"]');
  check('the name of another player is refused', await count('.pcard .err') === 1 && await count('#rn') === 1);
  await setRn('Анна');
  check('typing clears the error', await count('.pcard .err') === 0);
  await js(`document.getElementById('rn').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
  const stNow = () => js(`JSON.parse(localStorage.getItem('hat.v1.stats')).players`);
  check('Enter renames the player in the ratings and statistics', await count('#rn') === 0 && (await text('.pcard')).length > 0
    && await js(`[...document.querySelectorAll('.prow1 b')].map(b => b.textContent).includes('Анна')`) && !('аня' in await stNow()) && 'анна' in await stNow());
  check('…and in the remembered names, setups and the finished game', await js(`(() => { const n = JSON.parse(localStorage.getItem('hat.v1.names')); const su = JSON.parse(localStorage.getItem('hat.v1.setups'))[0].names; const f = JSON.parse(localStorage.getItem('hat.v1.finished')).players.map(p => p.name); return n.includes('Анна') && !n.includes('Аня') && su.includes('Анна') && f.includes('Анна'); })()`));
  await click('[data-act="rename"][data-n="Анна"]');
  await setRn('Аня');
  await click('[data-act="rename-ok"]');
  check('renaming back works too', 'аня' in await stNow() && !('анна' in await stNow()));
  await click('[data-act="rename"][data-n="Аня"]');
  await js(`document.getElementById('rn').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  check('Escape cancels', await count('#rn') === 0 && 'аня' in await stNow());
  await tapChart();
  check('a tap on the chart picks a game and keeps the screen', await screen() === 'ratings' && (await text('.tc-r')).includes('игра 1'));
  await click('[data-act="go"][data-v="results"]');
  check('"back" from the ratings returns to the results', await screen() === 'results');
  const statsBefore = await js(`localStorage.getItem('hat.v1.stats')`);
  await open(url);
  check('after reload the results come back, and the game is not counted twice', await screen() === 'results'
    && await count('.tr:not(.h)') === 3 && await js(`localStorage.getItem('hat.v1.stats')`) === statsBefore);
  await click('[data-act="go"][data-v="history"]');
  check('game history: every turn with its words and times', await screen() === 'history' && await count('.hturn') >= 3 && /\d/.test(await text('.hs')));
  await click('[data-act="go"][data-v="results"]');
  await click('[data-act="repeat"]');
  check('"Play again" opens the players screen', await screen() === 'players');
  const filled = () => js(`${live('.inp')}.map(e => e.value).filter(Boolean)`);
  check('…with the same players filled in', JSON.stringify(await filled()) === JSON.stringify(['Аня', 'Боря', 'Вика']));
  check('…and their name tags selected', await count('.ntag.on') === 3);
  check('confetti stops after leaving results', await js(`getComputedStyle(document.getElementById('confetti')).display`) === 'none');
  await click('[data-act="to-dicts"]');
  check('decks are prefilled', await count('.bx.on') >= 1);
  await click('[data-act="go"][data-v="settings"]');
  check('settings are prefilled (30 s, 20 words)', await count('[data-act="set"][data-k="explain"][data-v="30"].on') === 1 && await count('[data-act="set"][data-k="words"][data-v="20"].on') === 1);
  await click('[data-act="start-game"]');
  check('new game started', await screen() === 'handoff' && (await text('.tt b')).includes('1'));
  await click('[data-act="start-turn"]');
  await click('[data-act="pause"]');
  await click('[data-act="ask-leave"]');
  await click('[data-act="leave-yes"]');
  check('ratings list the three players of the finished game', await (async () => { await click('[data-act="open-ratings"]'); const n = await count('.pcard'); await click('[data-act="go"][data-v="start"]'); return n === 3; })());
  check('start screen has "Play again"', await count('[data-act="repeat"]') === 1);
  check('and "Continue" for the game in progress', await count('[data-act="continue"]') === 1);

  console.log('Remembered names as tags');
  await click('[data-act="new"]');
  check('"New game" starts with the last players and an empty row', JSON.stringify(await js(`${live('.inp')}.map(e => e.value)`)) === JSON.stringify(['Аня', 'Боря', 'Вика', '']));
  check('…and with the last settings', await js(`(() => { const d = JSON.parse(localStorage.getItem('hat.v1.draft')); return d.words === 20 && d.explain === 30 && d.extra === 10 && d.sel.length > 0; })()`));
  check('known names shown as tags, the players\' ones selected', await count('.ntag') === 3 && await count('.ntag.on') === 3);
  const tagBoxes = () => js(`JSON.stringify([...document.querySelectorAll('.ntag')].map(t => { const r = t.getBoundingClientRect(); return [t.dataset.n, Math.round(r.left), Math.round(r.width)]; }).sort())`);
  const tagsOn = await tagBoxes();
  for (const n of ['Аня', 'Боря', 'Вика']) await click(`.ntag[data-n="${n}"] .tx`);
  check('tapping a selected tag takes the name out', JSON.stringify(await filled()) === JSON.stringify([]) && await count('.ntag.on') === 0);
  check('choosing or dropping a name changes no tag\'s size or its place in the row', await tagBoxes() === tagsOn, `${tagsOn} → ${await tagBoxes()}`);
  await click('.ntag[data-n="Боря"] .tx');
  await click('.ntag[data-n="Аня"] .tx');
  await click('.ntag[data-n="Вика"] .tx');
  check('tapping tags fills the fields in order', JSON.stringify(await filled()) === JSON.stringify(['Боря', 'Аня', 'Вика']));
  check('tapped tags are selected', await count('.ntag.on') === 3);
  await click('.ntag[data-n="Аня"] .tx');
  check('second tap removes the name', JSON.stringify(await filled()) === JSON.stringify(['Боря', 'Вика']) && await count('.ntag.on') === 2);
  await click('.ntag[data-n="Вика"] .xx');
  check('✕ asks first: the statistics will be deleted too', await count('.sheet [data-act="del-player-yes"]') === 1 && await count('.ntag') === 3);
  await click('.sheet [data-act="del-player-yes"]');
  check('✕ forgets the name', await count('.ntag') === 2 && await count('.ntag[data-n="Вика"]') === 0);
  check('…but keeps the player in the list', JSON.stringify(await filled()) === JSON.stringify(['Боря', 'Вика']));
  await js(`(() => { const el = ${live('.inp')}[0]; el.value = 'аня'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('typing a known name selects its tag', await js(`document.querySelector('.ntag[data-n="Аня"]').classList.contains('on')`));

  console.log('Deleting saves on the start screen');
  await click('[data-act="go"][data-v="start"]');
  check('start screen offers "Continue" and "Play again"', await count('.swipe[data-kind="game"]') === 1 && await count('.swipe[data-kind="setup"]') === 1);
  await click('.swipe[data-kind="game"] .del');
  check('✕ deletes the unfinished game', await count('[data-act="continue"]') === 0);
  check('…and offers undo', (await text('.toast')).includes('удалена'));
  await click('.toast [data-act="undo"]');
  check('undo brings the game back', await count('[data-act="continue"]') === 1 && await count('.toast') === 0);
  const drag = async (sel, dx) => {
    const r = await js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 8; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + dx * i / 8, y: r.y, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x + dx, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(450);
  };
  await drag('.swipe[data-kind="setup"] > .btn', -40);
  check('a short swipe snaps back and deletes nothing', await screen() === 'start' && await count('[data-act="repeat"]') === 1);
  check('…and does not open the button', await screen() === 'start');
  await drag('.swipe[data-kind="setup"] > .btn', -260);
  check('a long swipe deletes the previous setup', await count('[data-act="repeat"]') === 0 && (await text('.toast')).includes('удалён'));
  check('…but keeps the unfinished game', await count('[data-act="continue"]') === 1);
  await click('[data-act="new"]');
  check('known names survive deleting the setup', await count('.ntag') === 2);
  await click('[data-act="go"][data-v="start"]');
  await click('[data-act="go"][data-v="rules"]');
  check('rules: the first step has its text', (await text('.step.w')).includes(await js(`document.documentElement.lang === 'en' ? 'Only you' : 'Слово видишь'`)) || (await text('.step.w')).includes('Слово видишь'));
  check('no JavaScript errors', errors.length === 0, errors.join(' | '));

  }
  if (PART === 'demo') {
  console.log('Right to left: the time bar runs from right to left');
  for (const lang of ['ar', 'fa', 'ps']) {
    await open(`${url}?r=rtl${lang}#demo=main&lang=${lang}`);
    const bar = await js(`(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const g = r('.rib .g'), o = r('.rib .o'), c = r('#cur'), b = [...document.querySelectorAll('.rib .mk')].map(m => m.getBoundingClientRect());
      return { extraLeftOfMain: o.right <= g.left + 1, cursorOnMain: c.left + c.width / 2 >= g.left && c.left + c.width / 2 <= g.right, bellAtBorder: Math.abs((b[0].left + b[0].width / 2) - (o.right + g.left) / 2) < 12 }; })()`);
    check(`${lang}: extra time is on the left, the cursor on the main part, the bell at the border`, bar.extraLeftOfMain && bar.cursorOnMain && bar.bellAtBorder, JSON.stringify(bar));
  }

  console.log('Lists: the chosen on top, smooth changes');
  await open(`${url}?r=2#demo=settings&lang=ru&wl=ru,en`);
  await click('[data-act="open-wordlang"]');
  const order0 = await js(`[...document.querySelectorAll('#llist > *')].map(e => e.dataset.k)`);
  const target = await js(`(() => { const r = [...document.querySelectorAll('#llist .lrow.chk:not(.on):not([disabled])')].pop(); return r ? r.dataset.v : ''; })()`);
  if (target) {
    await click(`[data-act="pin-lang"][data-v="${target}"]`);
    check('the language sheet is redrawn without sliding in again (no flicker)', await js(`document.querySelector('.overlay').classList.contains('still')`));
    const order = await js(`[...document.querySelectorAll('#llist > *')].map(e => e.dataset.k)`);
    check('a language just pinned stays under the finger while the list is open', JSON.stringify(order) === JSON.stringify(order0));
    await click('.sheet [data-act="sheet-close"]');
    await click('[data-act="open-wordlang"]');
    const order2 = await js(`[...document.querySelectorAll('#llist > *')].map(e => e.dataset.k)`);
    check('…and is on top, above the line, when the list opens again', order2.indexOf('l:' + target) < order2.indexOf('l:—') && order0.indexOf('l:' + target) > order0.indexOf('l:—'));
  }
  check('English and the system languages stay on top', (await js(`[...document.querySelectorAll('#llist > *')].map(e => e.dataset.k)`)).indexOf('l:en') < (await js(`[...document.querySelectorAll('#llist > *')].map(e => e.dataset.k)`)).indexOf('l:—'));
  await open(`${url}?r=3#demo=players&lang=ru`);
  const rows0 = await count('#plist .prow');
  check('the players of this game come first among the name tags when the screen opens', await js(`(() => { const t = [...document.querySelectorAll('.ntag')].map(e => e.classList.contains('on')); return t.indexOf(false) < 0 || t.lastIndexOf(true) < t.indexOf(false); })()`));
  const tags0 = await js(`[...document.querySelectorAll('.ntag')].map(e => e.dataset.n).join()`);
  await click('[data-act="del-player"][data-i="0"]');
  check('a removed player fades out where it was', await js(`document.querySelectorAll('#plist .prow.flip-out').length`) === 1 && await count('#plist .prow') === rows0 - 1);
  await sleep(800);
  check('…and is gone after the animation', await js(`document.querySelectorAll('.flip-out').length`) === 0);
  check('the tags keep their places while the screen is open', await js(`[...document.querySelectorAll('.ntag')].filter(e => !e.closest('.flip-out')).map(e => e.dataset.n).join()`) === tags0);


  console.log('Skipping words, custom dictionaries');
  await open(`${url}?r=sk#demo=main&lang=ru`);
  const skWord = await text('.wordcard .word');
  await adv(2000);
  await sleep(500); // a tap right after a screen opens belongs to the screen before (double-tap guard)
  await click('[data-act="skipword"]');
  check('a skipped word shows −1 and brings the next word', await count('.plus.minus') === 1 && (await text('.wordcard .word')) !== skWord);
  await click('[data-act="pause"]');
  await click('[data-act="end-turn"]');
  check('the summary marks the skipped word and gives the explainer −1', (await text('.list')).includes('−1') && (await text('.role.pts .st')).trim().startsWith('−1'));
  const marks = () => js(`[...document.querySelectorAll('.list .row .pill')].map(e => e.textContent.trim()).join('|')`);
  const pts = () => js(`[...document.querySelectorAll('.role.pts .st')].map(e => e.textContent.trim()).join(' ')`);
  check('with skipping every word answers to a tap, and the hint is the general one', await count('.list .row') === 2 && await count('[data-act="toggle"]') === 2 && (await text('.fnote')).includes('Нажмите на слово'), await text('.fnote'));
  await click('[data-act="toggle"][data-i="0"]');
  check('a skipped word turns into a guessed one: +1 to both', await marks() === '✓ угадано|↩ в шляпу' && await pts() === '+1 +1', `${await marks()} ${await pts()}`);
  await click('[data-act="toggle"][data-i="0"]');
  check('…and a guessed one into a skipped one', await marks() === '⏭ −1|↩ в шляпу' && await pts() === '−1 +0', `${await marks()} ${await pts()}`);
  await click('[data-act="toggle"][data-i="1"]');
  check('the last word: to the hat → skipped', await marks() === '⏭ −1|⏭ −1' && await pts() === '−2 +0', `${await marks()} ${await pts()}`);
  await click('[data-act="toggle"][data-i="1"]');
  check('…→ guessed', await marks() === '⏭ −1|✓ угадано' && await pts() === '+0 +1', `${await marks()} ${await pts()}`);
  await click('[data-act="toggle"][data-i="1"]');
  check('…→ to the hat again', await marks() === '⏭ −1|↩ в шляпу' && await pts() === '−1 +0', `${await marks()} ${await pts()}`);
  await open(`${url}?r=hd#demo=handoff&lang=ru`);
  check('the handoff says who takes the phone', (await text('.over')).includes('ТЕЛЕФОН БЕРЁТ'));
  await open(`${url}?r=cd#demo=dicts&lang=ru`);
  await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File(['Кот, пёс; «Hello» world — 42 кот!'], 'Мои слова.txt', { type: 'text/plain' })); const i = document.getElementById('dictfile'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(300);
  check('a text file becomes a custom dictionary named after the file, words found by letters, chosen at once', await js(`[...document.querySelectorAll('.gr.my .tn')].map(e => e.textContent).includes('Мои слова')`)
    && await count('.gr.my .bx.on') >= 1 && await js(`[...document.querySelectorAll('.gr.my')].some(r => r.textContent.includes('Мои слова') && r.textContent.includes('4'))`));
  await click('[data-act="rename-dict"]');
  await js(`(() => { const el = document.getElementById('rnd'); el.value = 'Черновик'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await click('[data-act="rename-dict-cancel"]');
  check('✕ cancels renaming a custom dictionary', await count('#rnd') === 0 && !await js(`[...document.querySelectorAll('.gr.my .tn')].map(e => e.textContent).includes('Черновик')`));
  await click('[data-act="rename-dict"]');
  await js(`(() => { const el = document.getElementById('rnd'); el.value = 'Наши'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
  check('✏️ renames a custom dictionary', await js(`[...document.querySelectorAll('.gr.my .tn')].map(e => e.textContent).includes('Наши')`));
  await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File(['зубная щётка\\nДед Мороз\\n猫\\nکتاب\\u200cخانه'], 'Фразы.txt', { type: 'text/plain' })); const i = document.getElementById('dictfile'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(300);
  check('line-per-entry custom file keeps two-word phrases, 1-char CJK and ZWNJ intact', await js(`(() => { const d = window.__pickit.S.demo.custom.find(x => x.name === 'Фразы'); return d && JSON.stringify(d.words) === JSON.stringify(['зубная щётка', 'Дед Мороз', '猫', 'کتاب\\u200cخانه']); })()`));
  await open(`${url}?r=ovback#demo=over&lang=ru`);
  await js(`window.dispatchEvent(new PopStateEvent('popstate'))`);
  check('pressing back on the "time is up" prompt opens the interrupt sheet', await count('.sheet [data-act="pause-game"]') === 1);
  await open(`${url}?r=rtln#demo=players&lang=ar`);
  await js(`(() => { const { S, render } = window.__pickit; S.setup.names = ['A→B', 'C', '']; render(); })()`);
  check('RTL arrow mirroring does not corrupt player input values', await js(`document.querySelector('.inp').value`) === 'A→B');
  await open(`${url}?r=bkp#lang=ru`);
  await js(`localStorage.clear()`);
  await open(`${url}?r=bkp2#lang=ru`);
  await click('[data-act="open-ratings"]');
  check('an empty phone offers "Import" on the ratings screen', await count('[data-act="export-backup"]') === 0 && await count('[data-act="import-backup"]') === 1);
  const feedBackup = () => js(`(() => {
    const data = JSON.stringify({
      pickit: 1, version: '0.1.31', at: '2026-12-05T12:00:00Z',
      log: [{ t: 'game', v: 1, id: 77, at: '2026-12-05T10:00:00Z', explainSec: 30, extraSec: 10, langs: ['ru', 'en'], players: ['Оля', 'Петя', 'Соня'], words: [{ k: 'nature.7:0', t: { ru: 'облако', en: 'cloud' } }, { k: 'nature.7:1', t: { ru: 'дождь', en: 'rain' } }], turns: [{ e: 0, g: 1, res: [{ w: 0, ok: true, ms: 4000 }] }, { e: 1, g: 2, res: [{ w: 1, ok: true, ms: 5000 }] }], left: [], mode: 'words', round: 1, skips: false }],
      names: ['Оля', 'Петя', 'Соня'],
      custom: [{ id: 'bkp1', name: 'Из бэкапа', words: ['слон', 'жираф'] }]
    });
    const dt = new DataTransfer();
    dt.items.add(new File([data], 'pickit.json', { type: 'application/json' }));
    const i = document.getElementById('backupfile');
    i.files = dt.files;
    i.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await feedBackup();
  await sleep(300);
  await feedBackup();
  await sleep(300);
  check('importing a JSON backup restores players, ratings and custom dictionaries without duplicates, and enables "Export"',
    await count('.pcard') === 3 && await count('[data-act="export-backup"]') === 1
    && await count('#bkpmsg:not(.err)') === 1
    && await js(`JSON.parse(localStorage.getItem('hat.v1.stats')).games === 1 && JSON.parse(localStorage.getItem('hat.v1.custom')).some(d => d.name === 'Из бэкапа')`));

  console.log('The difficulty slider of the decks screen');
  await open(`${url}?r=rar#demo=dicts&lang=ru`);
  {
    const P = 'window.__pickit';
    const range = () => js(`JSON.stringify(${P}.S.setup.rare)`);
    const label = () => js(`document.getElementById('rarv').textContent`);
    const words = async () => +(await js(`[...document.querySelectorAll('#dsel .st')].pop().textContent`)).replace(/\D/g, '');
    // the track and where its stops are, in percent: the ends of the segments
    const track = () => js(`(() => { const t = document.getElementById('rart'), b = t.getBoundingClientRect(), at = [0]; for (const sg of t.querySelectorAll('.sg')) at.push(at[at.length - 1] + parseFloat(sg.style.width)); return { x: b.left, y: b.top + b.height / 2, w: b.width, at }; })()`);
    // takes the knob that stands on a stop and brings it to another stop
    const drag = async (from, to) => {
      const t = await track(), x = i => t.x + t.w * t.at[i] / 100, a = x(from), b = x(to);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a, y: t.y, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= 8; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a + (b - a) * i / 8, y: t.y, button: 'left', buttons: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b, y: t.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(40);
    };
    // the segments are as long as their levels have words in the chosen decks: 6% each and a share of the other 70%
    const fits = async () => {
      const sizes = await js(`${P}.levelSizes(${P}.S.setup.sel)`), total = sizes.reduce((a, b) => a + b, 0), { at } = await track();
      return sizes.length === 5 && total > 0 && Math.abs(at[5] - 100) < 0.05 && sizes.every((n, i) => Math.abs(at[i + 1] - at[i] - 6 - 70 * n / total) < 0.05);
    };
    // the words of the chosen decks in a part of the scale, as the game would draw them
    const inRange = r => js(`${P}.pool(${P}.S.setup.sel, null, ${JSON.stringify(r)}).map(w => ${P}.Dict.text('ru', w.i))`);
    const usual = await words();
    check('the slider starts without the last level: the rarest tenth of the words stays out', await range() === '[0,90]' && await count('#rar .rk') === 2 && await count('#rar .sg') === 5 && await count('#rar .sg.in') === 4
      && usual > 1000 && (await text('#rar .rh span')) === 'Сложность:' && await label() === 'простые – редкие', `${await range()} ${usual} ${await label()}`);
    const first = (await track()).at;
    check('a segment is as long as its level has words in the chosen decks', await fits() && first[1] > 12 && first[5] - first[4] < first[1], first.join());
    {
      // a notch can be felt: the knob rests on it while the finger moves on a little, lands on the next one with a tick
      await js(`(() => { window.__ticks = 0; navigator.vibrate = () => { window.__ticks++; return true; }; })()`);
      const t = await track(), x = p => t.x + t.w * p / 100, a = t.at[4], b = t.at[5];
      const hi = () => js(`+document.getElementById('rar').style.getPropertyValue('--hi')`), ticks = () => js('window.__ticks');
      const move = p => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x(p), y: t.y, button: 'left', buttons: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x(a), y: t.y, button: 'left', buttons: 1, clickCount: 1 });
      await move(a + 2);
      check('the knob rests on its notch while the finger moves on a little', Math.abs(await hi() - a) < 0.01 && await range() === '[0,90]', String(await hi()));
      await move((a + b) / 2);
      const between = await hi();
      check('…then goes with the finger: between two notches nothing changes yet', between > a + 0.5 && between < b - 0.5 && await range() === '[0,90]' && await ticks() === 0, `${between} ${await range()}`);
      await move(b - 2);
      check('…and lands on the next notch a little early, with a tick: the range changes there', Math.abs(await hi() - b) < 0.01 && await range() === '[0,100]' && await ticks() === 1, `${await hi()} ${await range()} ${await ticks()}`);
      await move(a + 4);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x(a + 4), y: t.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(40);
      check('a knob let go between two notches goes to the nearer one', Math.abs(await hi() - a) < 0.01 && await range() === '[0,90]' && await ticks() === 2 && await words() === usual, `${await hi()} ${await range()} ${await ticks()}`);
    }
    await drag(4, 5);
    const all = await words();
    check('the right knob at the end takes every word in', await range() === '[0,100]' && all > usual && await label() === 'простые – диковинные' && await count('#rar .sg.in') === 5, `${await range()} ${all} ${await label()}`);
    await drag(5, 3);
    const easy = await words();
    check('the right knob moved left leaves the rare words out: the summary counts fewer words at once', await range() === '[0,75]' && easy < usual && easy > all * 0.5 && await label() === 'простые – нечастые', `${await range()} ${easy} of ${all}`);
    await drag(0, 2);
    const mid = await words();
    check('the left knob moved right leaves the common words out as well: one level is named alone', await range() === '[50,75]' && mid < easy * 0.6 && mid > 0 && await label() === 'нечастые' && await count('#rar .sg.in') === 1, `${await range()} ${mid} ${await label()}`);
    await drag(2, 5);
    check('a knob pushes the other one: they stay a level apart', await range() === '[90,100]' && await label() === 'диковинные', await range());
    const rare = await inRange([90, 100]), common = await inRange([0, 25]);
    check('the two ends of the scale hold different words: everyday ones and exotic ones', rare.length > 20 && common.length > 20 && !rare.some(w => common.includes(w))
      && (await inRange([0, 100])).length === all && await words() === rare.length, `${common.slice(0, 5).join()} | ${rare.slice(0, 5).join()}`);
    await js(`(() => { const k = document.querySelector('#rar .rk.lo'); k.focus(); for (const key of ['Home', 'ArrowRight']) k.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); })()`);
    check('the arrows of the keyboard move a knob level by level', await range() === '[25,100]' && await js(`document.querySelector('#rar .rk.lo').getAttribute('aria-valuenow') + document.querySelector('#rar .rk.lo').getAttribute('aria-valuetext')`) === '1знакомые', await range());
    const hard = await words();
    await click('[data-act="cell"][data-id$=".25"]:not(.on)');
    const then = (await track()).at;
    check('choosing a deck keeps the range and redraws the segments: a deck for adults makes the rare end longer', await range() === '[25,100]' && await words() > hard && await fits()
      && then[5] - then[4] > first[5] - first[4] && await count('#rar .sg.in') === 4, then.join());
    await click('[data-act="go"][data-v="settings"]');
    const shown = +(await text('.dsum')).replace(/\s/g, '').match(/\d+/g).pop(); // "35 словарей, 3 215 слов": the last number
    check('the settings count the words of the range, and the game is made of them', shown === await js(`${P}.pool(${P}.S.setup.sel, ${P}.S.setup.wordLangs, [25, 100]).length`) && shown < await js(`${P}.pool(${P}.S.setup.sel, ${P}.S.setup.wordLangs, [0, 100]).length`), String(shown));
    await click('[data-act="start-game"]');
    const allowed = new Set(await js(`${P}.pool(${P}.S.setup.sel, ${P}.S.setup.wordLangs, [25, 100]).map(w => w.k)`));
    const played = await js(`${P}.S.game.words.map(w => w.k)`);
    check('…no word of the game is from the part that was left out', await screen() === 'handoff' && played.length > 0 && played.every(k => allowed.has(k)) && await js(`JSON.stringify(${P}.S.game.setup.rare)`) === '[25,100]');
  }

  console.log('Start screen: the list scrolls over the hat, not over the top row');
  await open(`${url}?r=st#demo=start&lang=ru`);
  const st = () => js(`(() => { const r = q => { const b = document.querySelector(q).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; }; const s = document.getElementById('sscroll');
    return { top: r('.top'), hat: r('.hero svg'), btn: r('[data-act="new"]'), list: r('#sscroll'), more: s.classList.contains('more'), max: s.scrollHeight - s.clientHeight, mask: getComputedStyle(s).maskImage || getComputedStyle(s).webkitMaskImage }; })()`);
  const st0 = await st();
  check('"new game" starts below the hat, with saves under it and more to scroll', st0.btn[0] > st0.hat[1] && st0.max > 20 && st0.more, JSON.stringify(st0));
  check('the corner holds the ratings and the help, the cup first', await js(`[...document.querySelectorAll('.top .tl .ic')].map(b => b.dataset.act + (b.dataset.v || '')).join()`) === 'open-ratings,gorules');
  await js(`document.getElementById('sscroll').scrollTop = 99999`); await sleep(200);
  const st1 = await st();
  check('scrolled up, "new game" moves with the saves while the hat stands still', st1.btn[0] === st0.btn[0] - st0.max && st1.hat.join() === st0.hat.join(), JSON.stringify(st1));
  check('the list never reaches the top row and fades out under it; at its end the last save is whole', st1.list[0] >= st1.top[1] && /gradient/.test(st1.mask) && !st1.more);

  // What an iPhone does to the sound after a call or a locked screen, played out by hand: the engine suspended,
  // closed, deaf to "resume", or the page back from the background. A touch must bring the sound back every time.
  console.log('Sound comes back after it was cut off');
  await open(`${url}?r=snd#demo=main&lang=ru`);
  await js(`window.__pickit.S.ui.sound = true; window.__pickit.Snd.keep(true)`); // the clock of a turn is running: the engine stays awake
  const tap = async () => { await sleep(350); await js(`document.dispatchEvent(new Event('click'))`); await sleep(250); };
  const snd = () => js(`(() => { const c = window.__pickit.Snd.ctx; window.__ctxs = window.__ctxs || []; if (c && !window.__ctxs.includes(c)) window.__ctxs.push(c); return c ? c.state + '#' + window.__ctxs.indexOf(c) : 'none'; })()`);
  await tap();
  check('the sound engine runs while the clock of a turn does', await snd() === 'running#0', await snd());
  await js(`window.__pickit.Snd.ctx.suspend()`); await tap();
  check('suspended (a call, another app): a touch resumes the same engine', await snd() === 'running#0', await snd());
  await js(`window.__pickit.Snd.ctx.close()`); await tap();
  check('closed by the system: a touch makes a new engine', await snd() === 'running#1', await snd());
  await js(`(async () => { const c = window.__pickit.Snd.ctx; await c.suspend(); c.resume = () => Promise.resolve(); })()`);
  await tap();
  const deaf = await snd();
  await tap();
  check('stuck — it will not resume: the second touch replaces it', deaf === 'suspended#1' && await snd() === 'running#2', `${deaf} → ${await snd()}`);
  await js(`window.dispatchEvent(new Event('pageshow'))`); await tap();
  check('back from the background the engine may lie that it runs: the next touch always makes a new one', await snd() === 'running#3', await snd());
  await tap(); await tap();
  check('…and while all is well the engine is left alone', await snd() === 'running#3', await snd());
  check('at most one engine is alive at a time', await js(`window.__ctxs.filter(c => c.state !== 'closed').length`) === 1);
  // away from a running turn the engine sleeps, so the phone shows no speaker; a sound wakes it, a touch alone does not
  await js(`window.__pickit.Snd.keep(false)`); await sleep(3000);
  check('no turn is running: the engine goes to sleep by itself', await snd() === 'suspended#3', await snd());
  await tap(); await tap();
  check('…touches leave it asleep, and do not take it for dead', await snd() === 'suspended#3', await snd());
  await js(`window.__pickit.Snd.tick()`); await sleep(300);
  check('…a sound wakes it', await snd() === 'running#3', await snd());
  await sleep(3000);
  check('…and it sleeps again after the sound', await snd() === 'suspended#3', await snd());
  await js(`window.__pickit.Snd.keep(true)`); await sleep(300);
  check('a turn starts: the engine is awake for its clock', await snd() === 'running#3', await snd());
  await js(`window.__pickit.Snd.keep(false); window.__pickit.S.ui.sound = false`); await sleep(3000); await tap();
  check('with the sound off nothing is woken', await snd() === 'suspended#3', await snd());

  console.log('Words exist in every chosen card language');
  await open(`${url}?r=pool#demo=results&lang=ru`);
  for (const langs of [['ru'], ['en'], ['ru', 'en'], ['ru', 'de'], ['ja', 'es']]) {
    const bad = await js(`(() => { const { pool, Dict } = window.__pickit, ls = ${JSON.stringify(langs)}; const p = pool([...Dict.cells.keys()], ls); return p.length ? p.filter(w => ls.some(l => !Dict.text(l, w.i))).length : -1; })()`);
    check(`${langs.join('+')}: every word of the pool has a text in each language`, bad === 0);
  }
  check('concepts without a Russian word are played without Russian', await js(`(() => { const { pool, Dict } = window.__pickit, all = [...Dict.cells.keys()]; return pool(all, ['en']).length > pool(all, ['ru', 'en']).length; })()`));

  console.log('The hardest words: the largest of every column is lit, ties together');
  await open(`${url}?r=hard#demo=results&lang=ru`);
  const hardCols = () => js(`(() => { const rows = [...document.querySelectorAll('#hard .hw:not(.h)')].map(r => [...r.querySelectorAll('.n')].map(n => [n.textContent.trim(), !!n.querySelector('.mx')]));
    return [0, 1, 2].map(c => { const v = rows.map(r => parseInt(r[c][0], 10) || 0), max = Math.max(...v); return rows.every((r, i) => r[c][1] === (v[i] === max && max > 0)) ? 'ok' : 'bad:' + rows.map(r => r[c].join('/')).join(','); }).join(' ') + ' ' + rows.length; })()`);
  check('people, turns and seconds: exactly the largest ones are lit', /^ok ok ok [2-9]/.test(await hardCols()), await hardCols());
  // times that differ by a fraction of a second show the same number: both must be lit
  await js(`(() => { const { S, render } = window.__pickit; for (const h of S.game.history) for (const r of h.res) r.ms = 20000 + (r.w % 2) * 200; render(); })()`);
  const tied = await js(`[...document.querySelectorAll('#hard .hw:not(.h)')].map(r => { const n = r.querySelectorAll('.n')[2]; return parseInt(n.textContent, 10) + (n.querySelector('.mx') ? '*' : ''); }).join('|')`);
  const cells = tied.split('|'), top = Math.max(...cells.map(x => parseInt(x, 10)));
  check('the same seconds, a fraction apart: all of them are lit', cells.length >= 2 && cells.filter(x => parseInt(x, 10) === top).length >= 2 && cells.every(x => (parseInt(x, 10) === top) === x.endsWith('*')), tied);

  console.log('Another round with the same words');
  await open(`${url}?r=1#demo=results&lang=ru`);
  const wordsBefore = await js(`document.querySelectorAll('.tr:not(.h)').length`) && await js(`(() => { const s = document.querySelector('.tt small'); return s ? s.textContent : ''; })()`);
  check('the results end with three buttons: the same words, new words, a new game', await count('.foot .btn') === 3
    && await count('.foot [data-act="again"]') === 1 && await count('.foot [data-act="repeat"]') === 1 && await count('.foot [data-act="new"]') === 1
    && (await text('.foot [data-act="again"]')).includes('те же слова') && (await text('.foot [data-act="repeat"]')).includes('новые слова')
    && await count('.foot .btn.gold[data-act="again"]') === 1 && await count('.foot .btn.ink[data-act="repeat"]') === 1 && await count('.foot .btn.ghost[data-act="new"]') === 1);
  await click('[data-act="again"]');
  check('"the same words" asks how to explain: four ways, the next one in the classic order lit', await count('[data-act="replay"]') === 4
    && await count('[data-act="replay"].sug[data-v="gestures"]') === 1);
  await click('[data-act="sheet-close"]');
  check('…and can be cancelled', await count('[data-act="replay"]') === 0 && await screen() === 'results');
  await click('[data-act="again"]');
  await click('[data-act="replay"][data-v="gestures"]');
  check('another round: the handoff says round 2, the same words, gestures', await screen() === 'handoff'
    && (await text('.tt small')).includes('раунд 2') && (await text('.ruleline')).includes('жест'));
  check('…every word of the game is back in the hat', (await text('.stage svg text')) === '40');
  check('…the explainer shows the way to explain', (await text('.role.ex')).includes('\u{1F450}'));
  await click('[data-act="back-setup"]');
  check('"back" before another round starts returns to the results of the game', await screen() === 'results');
  await click('[data-act="again"]');
  await click('[data-act="replay"][data-v="gestures"]');
  await click('[data-act="start-turn"]');
  check('…and so does the turn', (await text('.role.ok .st')).includes('показывает') && (await text('.tt small')).includes('жестами'));

  }
  if (PART.startsWith('wide')) {
  // Nothing may be wider than its scroll area on any screen: a sideways scroll (or content cut off at the edge)
  // is a layout bug. Every demo screen, in languages with long words and right to left, narrow and wide, landscape.
  console.log('Nothing is wider than the screen');
  const SCREENS = ['start', 'update', 'news', 'updated', 'uilang', 'players', 'tags', 'dicts', 'settings', 'wordlang', 'handoff', 'interrupt', 'main', 'hurry',
    'extra', 'over', 'long', 'pause', 'summary', 'results', 'history', 'ratings', 'rename', 'rules', 'replay'];
  const PASSES = [[320, 640, ['ru', 'en', 'de', 'ta', 'ar', 'fa', 'ps', 'fil', 'ml', 'my', 'pl', 'am', 'yue', 'km', 'or', 'nl', 'ro']], [390, 844, ['ru', 'de', 'ta']], [844, 390, ['ru', 'de']]];
  const wide = [];
  let n = 0;
  // every size × language is one job; this slice takes its share of them
  const jobs = PASSES.flatMap(([w, h, langs]) => langs.map(lang => [w, h, lang])).filter((_, i) => i % WIDE === +PART.slice(4));
  for (const [w, h, lang] of jobs) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
    for (const scr of SCREENS) {
      await open(`${url}?n=${++n}#demo=${scr}&lang=${lang}`);
      const bad = await js(`(() => {
        const out = [], W = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth > W + 1) out.push('page ' + document.documentElement.scrollWidth + '>' + W);
        for (const el of document.querySelectorAll('.body,.scr,.sscroll,.llist,.sheet,.top,.foot'))
          if (el.scrollWidth > el.clientWidth + 1) {
            // name the elements that stick out, so the report says what to fix
            const r = el.getBoundingClientRect(), L = r.left + el.clientLeft, R = L + el.clientWidth;
            const who = [...el.querySelectorAll('*')].filter(c => { const q = c.getBoundingClientRect(); return q.width && (q.right > R + 1 || q.left < L - 1); })
              .concat([...el.querySelectorAll('*')].filter(c => c.scrollWidth > c.clientWidth + 1 && c.clientWidth > 0 && getComputedStyle(c).overflowX === 'visible'))
              .filter((c, i, all) => !all.some(o => o !== c && c.contains(o))).slice(0, 2)
              .map(c => c.tagName.toLowerCase() + '.' + String(c.className.baseVal ?? c.className).split(' ').join('.') + ' «' + (c.textContent || '').trim().slice(0, 18) + '»');
            out.push(el.className.split(' ')[0] + ' ' + el.scrollWidth + '>' + el.clientWidth + ' [' + who.join(', ') + ']');
          }
        return out.join(', ');
      })()`);
      if (bad) wide.push(`${scr} ${lang} ${w}×${h}: ${bad}`);
    }
  }
  check(`no screen is wider than its area (${n} screens checked)`, wide.length === 0, wide.slice(0, 12).join(' | '));
  check('no JavaScript errors on the demo screens', errors.length === 0, errors.join(' | '));

  }
  if (PART === 'frame') {
  // The screens of a turn keep one frame: the band, the players and the main button never move or change size
  console.log('One frame for the screens of a turn');
  for (const [w, h, name] of [[390, 844, 'upright'], [844, 390, 'sideways'], [1180, 820, 'tablet']]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
    const frames = {};
    for (const scr of ['handoff', 'main', 'extra', 'over', 'pause', 'summary']) {
      await open(`${url}?frame=${name}-${scr}#demo=${scr}&lang=ru`);
      frames[scr] = await js(`['.top', '.band', '.roles', '.actions', '.actions .btn:last-child'].map(q => { const e = document.querySelector('.scr.turn > ' + q) || document.querySelector('.scr.turn ' + q); if (!e) return 'none'; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)].join(); }).join(' | ')`);
    }
    const kinds = new Set(Object.values(frames).map(f => f.split(' | ').slice(0, 4).join(' | ')));
    check(`${name}: the title, the band, the players and the buttons sit in the same place on all six screens`, kinds.size === 1 && !Object.values(frames).join().includes('none'),
      Object.entries(frames).map(([k, v]) => k + ': ' + v).join('  ·  '));
    const ends = new Set(Object.values(frames).map(f => f.split(' | ')[4].split(',').slice(1).join()));
    check(`${name}: the main button keeps its height and its right edge`, new Set(Object.values(frames).map(f => f.split(' | ')[4].split(',').slice(1).join())).size === 1, [...ends].join(' / '));
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  }
  if (PART === 'still') {
  // A screen that fits stands still: a finger that has nothing to scroll under it does not drag the page (on a phone
  // it would bounce, or be pulled down to reload), and a list longer than its box still scrolls. Two fingers and a
  // double tap do not zoom. Real touches go in through the debugger, on a small phone and on a tall one.
  console.log('A screen that fits stands still, a long list scrolls, nothing zooms');
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  for (const [w, h] of [[320, 568], [390, 844]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
    const bad = [];
    let held = 0, scrolled = 0;
    for (const scr of ['start', 'players', 'tags', 'dicts', 'settings', 'rules', 'uilang', 'news', 'wordlang', 'handoff', 'interrupt', 'main', 'over', 'pause', 'summary', 'results', 'history', 'ratings']) {
      await open(`${url}?still=${w}-${scr}#demo=${scr}&lang=ru`);
      await js(`window.__moves = []; window.addEventListener('touchmove', e => window.__moves.push(e.defaultPrevented)); 0`);
      for (const fy of [0.04, 0.3, 0.55, 0.8, 0.95]) {
        const x = Math.round(w / 2), y = Math.round(h * fy);
        // what the finger is on: the nearest box around it that has more content than height, if there is one
        const was = await js(`(() => { window.__moves.length = 0; const long = e => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);
          let box = null; for (let e = document.elementFromPoint(${x}, ${y}); e && e !== document.documentElement; e = e.parentElement) if (long(e)) { box = e; break; }
          const edge = [...document.querySelectorAll('#app *')].filter(long).some(e => { const r = e.getBoundingClientRect(); return Math.abs(${y} - r.top) < 8 || Math.abs(${y} - r.bottom) < 8; });
          window.__box = box; return { edge, box: box ? box.className.split(' ')[0] : '', top: box ? box.scrollTop : 0, room: box ? box.scrollHeight - box.clientHeight - box.scrollTop : 0 }; })()`);
        if (was.edge) continue; // on the very edge of a list Chrome's two hit tests (of the page and of its scrolling) may disagree by a pixel or two
        await touch('touchStart', [[x, y]]);
        for (let i = 1; i <= 6; i++) { await touch('touchMove', [[x, y - i * 12]]); await sleep(10); }
        await touch('touchEnd', []);
        await sleep(120);
        const now = await js(`({ prevented: window.__moves.some(Boolean), moves: window.__moves.length, top: window.__box ? window.__box.scrollTop : 0, page: document.documentElement.scrollTop + document.body.scrollTop + window.scrollY, scale: visualViewport.scale })`);
        if (now.page || now.scale !== 1) bad.push(`${scr} at ${fy}: the page moved (${now.page}, ×${now.scale})`);
        if (!was.box) { held++; if (!now.prevented) bad.push(`${scr} at ${fy}: nothing to scroll, and the move was not stopped`); }
        else if (was.room > 4) { scrolled++; if (now.prevented || now.top <= was.top) bad.push(`${scr} at ${fy}: .${was.box} has ${was.room} px below and did not scroll (${was.top} → ${now.top})`); }
      }
    }
    check(`${w}×${h}: where nothing scrolls the page is held (${held} places), a long list scrolls under the finger (${scrolled} places)`, !bad.length && held > 35 && scrolled > 12, bad.slice(0, 6).join('; '));
  }
  for (const scr of ['main', 'dicts', 'players']) {
    await open(`${url}?zoom=${scr}#demo=${scr}&lang=ru`);
    const two = d => [[195 - d, 400], [195 + d, 400]];
    await touch('touchStart', two(20));
    for (let i = 1; i <= 10; i++) { await touch('touchMove', two(20 + i * 12)); await sleep(16); }
    await touch('touchEnd', []);
    await sleep(250);
    const pinch = await js(`visualViewport.scale`);
    for (let i = 0; i < 2; i++) { await touch('touchStart', [[195, 300]]); await touch('touchEnd', []); await sleep(60); }
    await sleep(350);
    const tap = await js(`visualViewport.scale`);
    check(`${scr}: two fingers moving apart and a double tap leave the page at its size`, pinch === 1 && tap === 1, `×${pinch} after the pinch, ×${tap} after the double tap`);
  }
  // A press where the page holds the finger's moves, recognized as a button of iOS recognizes it (src/press.js): the
  // finger went down on a control and came up on it. A thumb rolls a little while it presses: iOS Safari tells of
  // every pixel with a "touchmove" and gives no "click" after one that was cancelled, Chrome does the same after a
  // slide longer than a tap. The page takes such a press itself, once: no second word for the "click" of a browser.
  {
    const words = () => js(`window.__pickit.S.game.turn.log.length`);
    const got = () => js(`(() => { const r = document.querySelector('[data-act="guess"]').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()`);
    const turn = async name => { await open(`${url}?press=${name}#demo=main&lang=ru`); await sleep(450); return got(); }; // a word that has just come up is deaf for a moment
    const drag = async (x, y, steps) => { for (const [dx, dy] of steps) { await touch('touchMove', [[x + dx, y + dy]]); await sleep(10); } };
    const slide = async (x, y, steps) => { await touch('touchStart', [[x, y]]); await drag(x, y, steps); await touch('touchEnd', []); await sleep(200); };
    const lit = () => js(`(() => { const b = document.querySelector('[data-act="guess"]'); return (b.classList.contains('pressed') ? 'lit' : 'dark') + (b.classList.contains('off') ? ' off' : ''); })()`);
    let [x, y] = await turn('tap');
    await slide(x, y, []); await sleep(300); await slide(x, y, []);
    check('"Got it": a tap is a word, two taps are two', await words() === 2, `${await words()}`);
    [x, y] = await turn('slide');
    await slide(x, y, [[5, 0], [10, 1], [15, 2], [20, 2]]);
    check('…a finger that slid 20 px along the button and came up on it has pressed it, once', await words() === 1, `${await words()}`);
    [x, y] = await turn('far');
    await slide(x, y, [[20, 0], [40, 0], [60, 0], [80, 0], [100, 0], [60, 0]]);
    check('…and so has one that went a hundred along it: how far does not matter, only where it comes up', await words() === 1, `${await words()}`);
    [x, y] = await turn('away');
    const up = [[0, -15], [0, -30], [0, -45], [0, -60], [0, -75], [0, -90]];
    await touch('touchStart', [[x, y]]);
    const l0 = await lit();
    await drag(x, y, up);
    const l1 = await lit();
    await touch('touchEnd', []); await sleep(200);
    check('…a finger that left the button has not: the button was lit under it and went dark when it left', await words() === 0 && l0 === 'lit' && l1 === 'dark off', `${await words()} words, ${l0} → ${l1}`);
    check('…and nothing is left of that touch on the button', await lit() === 'dark', await lit());
    await touch('touchStart', [[x, y]]);
    await drag(x, y, up);
    await drag(x, y, [...up].reverse().concat([[0, 0]]));
    const l2 = await lit();
    await touch('touchEnd', []); await sleep(200);
    check('…a finger that left and came back has: the button lit up again under it', await words() === 1 && l2 === 'lit', `${await words()} words, ${l2}`);
    [x, y] = await turn('two');
    await touch('touchStart', [[x, y]]); await sleep(20);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }, { x: x - 60, y: y - 300, id: 1 }] }); await sleep(20);
    await touch('touchEnd', []); await sleep(200);
    check('…a second finger takes the press away', await words() === 0, `${await words()}`);
    // what an iPhone sends: a move of two pixels, cancelled by the page, and then no "click"
    const iphone = redraw => js(`(() => { const el = document.elementFromPoint(${x}, ${y});
      const ev = (type, dx) => { const t = new Touch({ identifier: 1, target: el, clientX: ${x} + dx, clientY: ${y} }), on = type === 'touchend' ? [] : [t];
        return new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: on, targetTouches: on, changedTouches: [t] }); };
      el.dispatchEvent(ev('touchstart', 0));
      let held = true;
      if (${redraw}) window.__pickit.render(); else { const mv = ev('touchmove', 2); el.dispatchEvent(mv); held = mv.defaultPrevented; }
      el.dispatchEvent(ev('touchend', ${redraw} ? 0 : 2));
      return held; })()`);
    [x, y] = await turn('roll');
    const held = await iphone(false);
    check('…a thumb that rolled two pixels (an iPhone tells of the move and, the move being held, of no click) has pressed it', held && await words() === 1, `held ${held}, words ${await words()}`);
    [x, y] = await turn('redraw');
    await iphone(true);
    check('…and so has a finger under which the screen was drawn again (an iPhone gives no click to a button that is gone)', await words() === 1, `${await words()}`);
    [x, y] = await turn('redraw-chrome');
    await touch('touchStart', [[x, y]]); await sleep(30); await js(`window.__pickit.render()`); await sleep(30); await touch('touchEnd', []); await sleep(200);
    check('…where the browser does give that click (Chrome) it is still one word, not two', await words() === 1, `${await words()}`);
  }
  check('the page asks the phone not to zoom it: the viewport and "touch-action" of the page', await js(`/maximum-scale=1/.test(document.querySelector('meta[name=viewport]').content) && !/auto|manipulation|pinch-zoom/.test(getComputedStyle(document.documentElement).touchAction + getComputedStyle(document.body).touchAction)`));
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  }
  if (PART === 'slow') {
  // A slow network: a local server hands the page out piece by piece, as far as the test tells it to
  console.log('Playing while the page is still loading');
  {
    const html = readFileSync(join(root, 'index.html'));
    const starts = [...html.toString('latin1').matchAll(/<script type="application\/octet-stream" id="dz-t-([a-z]+)">/g)].map(m => ({ id: m[1], at: m.index, body: m.index + m[0].length }));
    let res = null, sent = 0, want = 0;
    const pump = () => { if (res && want > sent) { res.write(html.subarray(sent, want)); sent = want; if (sent >= html.length) res.end(); } };
    const upTo = async n => { want = Math.min(n, html.length); pump(); await sleep(400); };
    const server = createServer((req, r) => {
      if (req.url !== '/') { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res = r; sent = 0; pump();
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    try {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      const before = errors.length;
      check('the code sits before the dictionaries in the page', html.indexOf('id="dz-ui"') < starts[0].at && html.lastIndexOf('</script>', starts[0].at) > html.indexOf('id="dz-ui"') && starts.length >= 25);
      want = starts[0].at; // everything up to the first dictionary
      await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
      for (let i = 0; i < 50 && !(await js(`!!document.querySelector('#app[data-screen]')`).catch(() => false)); i++) await sleep(100);
      check('the game starts before any dictionary has arrived', await screen() === 'start' && await count('#nojs') === 0
        && await js(`document.readyState`) === 'loading' && await count('script[id^="dz-t-"]') === 0, `${Math.round(starts[0].at / 1024)} of ${Math.round(html.length / 1024)} KB`);
      await click('[data-act="new"]');
      const typeName = name => js(`(() => { const all = ${live('.inp')}; const el = all[all.length - 1]; el.value = ${JSON.stringify(name)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await typeName('Аня'); await typeName('Боря');
      await click('#next');
      const rows = () => js(`[...document.querySelectorAll('.gr.tree[data-th]')].map(r => r.dataset.th + (r.classList.contains('wait') ? '-' : '+')).join(' ')`);
      const bar = () => text('#dload b');
      check('no dictionaries yet: every theme waits, its boxes are off, the bar says 0', await screen() === 'dicts' && !(await rows()).includes('+')
        && await count('.gr.tree [data-act="cell"]:not([disabled])') === 0 && /\b0 \/ \d+/.test(await bar()), await bar());
      check('the themes on the screen go in the order of the page', (await rows()).replace(/[-+]/g, '').split(' ').join() === starts.map(s => s.id).join());
      await click('[data-act="go"][data-v="settings"]');
      check('the usual choice of decks is kept, and the game waits for them: "start" is off, with the bar', await screen() === 'settings'
        && await js(`document.querySelector('[data-act="start-game"]').disabled`) === true && await count('#dload') === 1);
      await click('[data-act="go"][data-v="dicts"]');
      await click('[data-act="clear"]');
      await click('.agecol[data-age="10"]');
      check('…and choosing a column picks nothing', await count('.bx.on') === 0 && await js(`document.querySelector('[data-v="settings"]').disabled`) === true);

      await upTo(starts[3].body + 2000); // three themes whole, the fourth cut in the middle
      const three = starts.slice(0, 3).map(s => s.id + '+').join(' ');
      check('three themes arrived: their rows wake up in place, the fourth still waits', (await rows()).startsWith(three + ' ' + starts[3].id + '-')
        && (await rows()).split('+').length === 4 && /\b3 \/ \d+/.test(await bar()), `${await rows()} | ${await bar()}`);
      check('…their boxes can be tapped, the others cannot', await count(`.gr.tree[data-th="${starts[0].id}"] [data-act="cell"]:not([disabled])`) > 0
        && await count(`.gr.tree[data-th="${starts[3].id}"] [data-act="cell"]:not([disabled])`) === 0);
      await click('.agecol[data-age="10"]');
      const picked = await js(`[...document.querySelectorAll('[data-act="cell"].on')].map(b => b.dataset.id.split('.')[0])`);
      check('a column picks only what has arrived', picked.length > 0 && picked.every(id => starts.slice(0, 3).some(s => s.id === id)), picked.join());
      check('…and the summary counts their words', /[1-9]\d*/.test((await text('#dsel span')).replace(/10\+/, '')), await text('#dsel span'));
      await click('[data-act="go"][data-v="settings"]');
      check('a game can start while the rest is loading', await screen() === 'settings' && await js(`document.querySelector('[data-act="start-game"]').disabled`) === false
        && await js(`document.readyState`) === 'loading');
      await click('[data-act="start-game"]');
      check('…and it does', await screen() === 'handoff');
      await click('[data-act="start-turn"]');
      check('…with a word on the card', (await text('.word')).trim().length > 0, await text('.word'));

      await upTo(html.length);
      for (let i = 0; i < 30 && await js(`document.readyState`) === 'loading'; i++) await sleep(100);
      check('the whole page arrives while a turn is played, and the turn goes on', await js(`document.readyState`) !== 'loading' && await screen() === 'turn');
      check('every dictionary block is in the page, in the same order', await js(`[...document.querySelectorAll('script[id^="dz-t-"]')].map(e => e.id.slice(5)).join()`) === starts.map(s => s.id).join());
      check('no JavaScript errors while loading', errors.length === before, errors.slice(before).join(' | '));
    } finally { server.close(); if (res) res.destroy(); }
  }
  }
  if (PART === 'tenths') {
  // The same page handed out a tenth at a time, and a page that breaks off for good in the middle
  {
    const html = readFileSync(join(root, 'index.html')), page = html.toString('latin1');
    const starts = [...page.matchAll(/<script type="application\/octet-stream" id="dz-t-([a-z]+)">/g)].map(m => ({ id: m[1], at: m.index, body: m.index + m[0].length }));
    const endMark = page.indexOf('<i id="dz-end"'), endTag = page.indexOf('>', endMark) + 1;
    const codeEnd = page.lastIndexOf('</script>', starts[0].at) + 9;
    // a theme is whole once the parser has seen the tag that follows it
    const whole = sent => starts.filter((_, i) => sent >= (i + 1 < starts.length ? starts[i + 1].body : endTag)).length;
    let res = null, sent = 0, want = 0, cutAt = 0;
    const pump = () => {
      if (!res || want <= sent) return;
      res.write(html.subarray(sent, want)); sent = want;
      if (sent >= html.length || (cutAt && sent >= cutAt)) res.end(); // the whole page, or a connection that drops
    };
    const upTo = async n => { want = Math.min(n, html.length); pump(); await sleep(450); };
    const server = createServer((req, r) => {
      if (req.url.split('?')[0] !== '/') { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res = r; sent = 0; pump();
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const state = () => js(`(() => { const app = document.getElementById('app'), bar = document.querySelector('#dload b');
      return { started: !!app.dataset.screen, screen: app.dataset.screen || '', splash: !!document.querySelector('.splash'), nojs: !!document.getElementById('nojs') && getComputedStyle(document.getElementById('nojs')).display !== 'none',
        blocks: document.querySelectorAll('script[id^="dz-t-"]').length, awake: document.querySelectorAll('.gr.tree[data-th]:not(.wait)').length, rows: document.querySelectorAll('.gr.tree[data-th]').length,
        bar: bar ? bar.textContent.replace(/[^0-9/]/g, '') : '', ready: document.readyState }; })()`);
    const typeName = name => js(`(() => { const all = ${live('.inp')}; const el = all[all.length - 1]; el.value = ${JSON.stringify(name)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    try {
      console.log('The page arrives a tenth at a time');
      const before = errors.length;
      want = 2000; cutAt = 0; // the first bytes go at once: a browser waits for them before it shows anything
      await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?tenths` });
      await sleep(300);
      let onDecks = false, played = false, lastAwake = -1, grew = 0;
      for (let pct = 10; pct <= 100; pct += 10) {
        const bytes = Math.floor(html.length * pct / 100);
        await upTo(bytes);
        if (pct === 100) for (let i = 0; i < 30 && (await state()).ready === 'loading'; i++) await sleep(100);
        const st = await state(), codeIn = bytes >= codeEnd, expect = whole(bytes);
        if (!codeIn) { // the code has not arrived: the hat waits, nothing says "the game did not start"
          check(`${pct}%: before the code is in, the hat is shown and no "did not start"`, !st.started && st.splash && !st.nojs, JSON.stringify(st));
          continue;
        }
        if (!onDecks) { // the game is on: go to the decks and stay there, watching the themes come
          check(`${pct}%: the game is on the screen`, st.started && st.screen === 'start' && !st.splash, JSON.stringify(st));
          await click('[data-act="new"]'); await typeName('Аня'); await typeName('Боря'); await click('#next');
          await click('[data-act="clear"]').catch(() => { });
          onDecks = true;
        }
        const now = await state();
        check(`${pct}%: ${expect} of ${starts.length} themes are whole, and exactly those are awake`, now.screen === 'dicts' && now.awake === expect && now.rows === starts.length
          && (expect === starts.length ? now.bar === '' : now.bar === `${expect}/${starts.length}`), `${JSON.stringify(now)}, ${Math.round(bytes / 1024)} KB`);
        if (now.awake > lastAwake && lastAwake >= 0) grew++;
        lastAwake = now.awake;
        if (!played && expect >= 2 && pct < 100) { // play a turn in the middle of the download, then come back to the decks
          played = true;
          await click('.agecol[data-age="10"]');
          await click('[data-act="go"][data-v="settings"]');
          await click('[data-act="start-game"]');
          await click('[data-act="start-turn"]');
          const word = (await text('.word')).trim();
          await click('[data-act="guess"]');
          check(`${pct}%: a game is played while the page is still loading`, await screen() === 'turn' && word.length > 0 && (await state()).ready === 'loading', word);
          await click('[data-act="pause"]'); await click('[data-act="ask-leave"]'); await click('[data-act="leave-yes"]');
          await click('[data-act="new"]'); await click('#next');
        }
      }
      check('the themes woke up step by step, not all at once', grew >= 4, `woke up in ${grew} steps`);
      check('at the end every theme is awake and the bar is gone', lastAwake === starts.length && await count('#dload') === 0);
      check('no JavaScript errors on the way', errors.length === before, errors.slice(before).join(' | '));

      console.log('The connection drops for good in the middle of the page');
      const errs = errors.length;
      const cut = starts[9].body + Math.floor((starts[10].at - starts[9].body) / 2); // the tenth theme is cut in half
      want = cut; cutAt = cut;
      await js(`localStorage.clear(); sessionStorage.clear()`); // a first visit, not a return to the screen of the run before
      await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?cut` });
      for (let i = 0; i < 60 && (await state().catch(() => ({ ready: 'loading' }))).ready === 'loading'; i++) await sleep(100);
      const c0 = await state();
      check('a page cut short still starts the game', c0.started && c0.screen === 'start' && c0.ready !== 'loading', JSON.stringify(c0));
      await click('[data-act="new"]'); await typeName('Аня'); await typeName('Боря'); await click('#next');
      const c1 = await state();
      check('the themes that arrived whole can be chosen; the one cut in half and the rest cannot', c1.awake === 9 && c1.blocks === 10 && c1.bar === `9/${starts.length}`, JSON.stringify(c1));
      await click('[data-act="clear"]').catch(() => { });
      await click('.agecol[data-age="13"]');
      const sel = await js(`[...document.querySelectorAll('[data-act="cell"].on')].map(b => b.dataset.id.split('.')[0])`);
      check('…a column takes only whole themes', sel.length > 0 && sel.every(id => starts.slice(0, 9).some(x => x.id === id)), sel.join());
      await click('[data-act="go"][data-v="settings"]');
      await click('[data-act="start-game"]');
      await click('[data-act="start-turn"]');
      check('…and a game is played with them', await screen() === 'turn' && (await text('.word')).trim().length > 0);
      check('no JavaScript errors from the broken block', errors.length === errs, errors.slice(errs).join(' | '));
    } finally { server.close(); if (res) res.destroy(); }
  }
  }
  if (PART === 'unpack') {
  // The unpackers of the page itself (minified, in a real browser) against the unpacker run here from src/pack.js:
  // every language of every theme, the rarity of every word and the UI texts of every language, word for word. Twice: with the WebAssembly
  // unpacker the page prefers and with the JavaScript one it falls back to where there is no WebAssembly. What is
  // unpacked here is compared with dicts/ and src/i18n/ by test/bundle.test.mjs, so the two together say that the
  // page gives back its source.
  const bundle = readBundle(readFileSync(join(root, 'index.html'), 'utf8'));
  const want = unpackWords(bundle), texts = unpackTexts(bundle), bands = unpackRarity(bundle).map(b => [...b]);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (/nowasm/.test(location.search)) window.WebAssembly = undefined;` });
  for (const engine of ['WebAssembly', 'JavaScript']) {
    console.log(`The page unpacks its own data: ${engine}`);
    const errs = errors.length;
    await open(`${url}?r=unpack-${engine === 'JavaScript' ? 'nowasm' : 'wasm'}#demo=start&lang=en`);
    check(`the page unpacks with ${engine}`, await js(`window.__pickit.wasm`) === (engine === 'WebAssembly'));
    const order = await js(`window.__pickit.Dict.order.map(th => [th.id, th.n])`);
    check('the page counts the themes as the index does', JSON.stringify(order) === JSON.stringify(bundle.themes.map(th => [th.id, th.n])));
    check('every block has arrived', await js(`window.__pickit.Dict.done()`) === true);
    const wrong = [];
    let words = 0, ms = 0;
    for (const lang of bundle.index.cols) {
      const t0 = Date.now();
      const got = await js(`window.__pickit.Dict.order.map(th => window.__pickit.Dict.col(th, ${JSON.stringify(lang)}))`);
      ms += Date.now() - t0;
      want[lang].forEach((w, ti) => {
        const g = got[ti] || [], at = w.findIndex((x, i) => x !== g[i]);
        if (g.length !== w.length || at >= 0) wrong.push(`${lang} in ${bundle.themes[ti].id}: ${got[ti] ? `line ${at + 1} is ${JSON.stringify(g[at])}, not ${JSON.stringify(w[at])}` : 'not unpacked'}`);
        words += w.filter(Boolean).length;
      });
    }
    check(`the words of all ${bundle.index.cols.length} languages in all ${bundle.themes.length} themes are unpacked by the page word for word (${words} words, ${(ms / 1000).toFixed(1)} s)`, !wrong.length && words > 100000, wrong.slice(0, 5).join('; '));
    const rare = await js(`window.__pickit.Dict.order.map(th => { const b = window.__pickit.Dict.rare(th); return b && [...b]; })`);
    check(`the rarity of the words of all ${bundle.themes.length} themes is unpacked by the page band for band (${bundle.index.rare} bands)`, JSON.stringify(rare) === JSON.stringify(bands) && bands.flat().length === bundle.themes.reduce((s, th) => s + th.n, 0));
    check('no theme is marked as damaged, no model is kept after a language is unpacked', await js(`window.__pickit.Dict.order.every(th => !th.bad) && [...window.__pickit.Dict.models.values()].every(st => !st.m && !st.job)`) === true);
    const bad = [];
    for (const lang of bundle.ui.langs) if (await js(`JSON.stringify(window.__pickit.TEXT[${JSON.stringify(lang)}])`) !== JSON.stringify(texts[lang])) bad.push(lang);
    check(`the UI texts of all ${bundle.ui.langs.length} languages are unpacked by the page word for word`, !bad.length && bundle.ui.langs.length > 20, bad.join());
    check('no JavaScript errors while unpacking', errors.length === errs, errors.slice(errs).join(' | '));
  }
  }
  if (PART === 'offline') {
  // The page on a site, with its worker (sw.js): it opens without a network, a new version is downloaded behind a
  // game that goes on, and the "update" button appears only when the whole new version is on the phone. The site
  // is a server here that hands out any of three versions of the page and of sw.js, can hold a download back and
  // can drop off the network altogether.
  {
    const html1 = readFileSync(join(root, 'index.html'), 'utf8'), sw1 = readFileSync(join(root, 'sw.js'), 'utf8');
    const v1 = (/<meta name="version" content="([^"]+)">/.exec(html1) || [])[1] || '';
    // the next releases: the same page and worker with another version in them
    // …and its own notes of what is new, with a line that would break a page that trusted it
    const notesOf = v => [{ v, text: { en: [`New in ${v}`, '<b id="evil">tags</b> stay text'], ru: [`Новое в ${v}`, 'вторая строка'] } }, { v: '0.0.1', text: { en: ['Long ago'] } }];
    const next = v => ({ v, html: html1.split(`"${v1}"`).join(`"${v}"`).split(`/v${v1}"`).join(`/v${v}"`)
      .replace(/(<script type="application\/json" id="notes">)[^<]*/, (m, tag) => tag + JSON.stringify(notesOf(v)).replace(/</g, '\\u003c')), sw: sw1.split(`"${v1}"`).join(`"${v}"`) });
    const R = [{ v: v1, html: html1, sw: sw1 }, next('99.0.1'), next('99.0.2')];
    const site = { page: 0, sw: 0, offline: false, hold: null, pages: 0, asked: [] };
    const server = createServer(async (req, r) => {
      if (site.offline) { req.socket.destroy(); return; }
      const path = req.url.split('?')[0];
      site.asked.push(req.url);
      if (path === '/game/' || path === '/game/index.html') {
        site.pages++;
        if (site.hold) await site.hold;
        if (site.offline) { req.socket.destroy(); return; }
        r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'max-age=600' }); // as the site does
        r.end(R[site.page].html);
      } else if (path === '/game/sw.js') {
        r.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'max-age=600' });
        r.end(R[site.sw].sw);
      } else if (path === '/away') { // another page of the site, out of the worker's reach
        r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        r.end('<!doctype html><title>away</title>');
      } else { r.writeHead(404); r.end(); }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const home = `http://127.0.0.1:${server.address().port}/game/`;
    const until = async (expr, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { if (await js(expr).catch(() => false)) return true; await sleep(100); } return false; };
    const version = () => js(`document.querySelector('meta[name=version]').content`);
    const st = () => js(`(async () => { const reg = await navigator.serviceWorker.getRegistration(); return { controlled: !!navigator.serviceWorker.controller, waiting: !!(reg && reg.waiting), installing: !!(reg && reg.installing),
      toast: !!document.querySelector('#update'), updated: !!document.querySelector('#updated'), caches: (await caches.keys()).join('|'), v: document.querySelector('meta[name=version]').content, screen: document.getElementById('app').dataset.screen }; })()`);
    try {
      console.log('The game without a network, and new versions');
      const before = errors.length;
      check('the page and the worker say the same version', !!v1 && sw1.includes(`"${v1}"`) && R[1].html.includes('content="99.0.1"') && R[1].sw.includes('"99.0.1"') && !R[1].sw.includes(`"${v1}"`), v1);
      await open(home);
      check('a first visit: the worker installs itself and looks after the open page', await until(`!!navigator.serviceWorker.controller`), JSON.stringify(await st()));
      let s = await st();
      check('…the page is kept under its version, and no update is offered', s.caches === `pickit /game/ ${v1}` && !s.toast && !s.waiting && s.screen === 'start', JSON.stringify(s));
      check('…a phone that has never played is told nothing about what is new', !s.updated && await js(`localStorage.getItem('hat.v1.ver')`) === JSON.stringify(v1), JSON.stringify(s));
      check('…and the page was downloaded once, not twice', site.pages === 1, site.asked.join(' '));

      site.offline = true;
      await open(home);
      s = await st();
      check('no network: the game opens', s.screen === 'start' && s.v === v1 && s.controlled && await count('#nojs') === 0, JSON.stringify(s));
      await open(home + 'index.html?from=share#lang=en');
      check('…under its other name too, with whatever follows the address', await screen() === 'start' && await version() === v1);

      // a release: the site has a new worker and a new page; the page is slow to arrive
      site.offline = false; site.page = 1; site.sw = 1;
      let release; site.hold = new Promise(r => { release = r; });
      await open(home);
      check('a new version on the site: the page that opens is still the kept one', await version() === v1 && await screen() === 'start');
      check('…the new worker is downloading its page', await until(`navigator.serviceWorker.getRegistration().then(r => !!r.installing)`), JSON.stringify(await st()));
      await sleep(700);
      s = await st();
      check('…and while it is on its way there is no "update" button', !s.toast && !s.waiting && s.installing, JSON.stringify(s));
      release(); site.hold = null;
      check('the whole new version has arrived: the button appears on the start screen', await until(`!!document.querySelector('#update')`), JSON.stringify(await st()));
      s = await st();
      check('…the new version waits, the old one is still played', s.waiting && s.v === v1 && s.caches.split('|').length === 2, JSON.stringify(s));
      check('…the line names the new version, with "what is new" and the button', (await text('#update span')).includes('99.0.1') && await count('#update [data-act="whats-new"]') === 1 && await count('#update [data-act="update"]') === 1, await text('#update'));
      await click('#update [data-act="whats-new"]');
      const news = () => js(`[...document.querySelectorAll('.sheet .news section')].map(x => x.querySelector('h4').textContent + ': ' + [...x.querySelectorAll('li')].map(li => li.textContent).join(' | ')).join(' ; ')`);
      check('what is new is read from the version that waits, not from the one that is played', await news() === '99.0.1: New in 99.0.1 | <b id="evil">tags</b> stay text', await news());
      check('…as text: nothing in it becomes a part of the page', await count('#evil') === 0);
      check('…with the button to take it, and a way back', await count('.sheet [data-act="update"]') === 1 && await count('.sheet [data-act="sheet-close"]') === 1);
      await click('.sheet [data-act="sheet-close"]');
      check('…closing it leaves the offer where it was', await count('.sheet') === 0 && await count('#update') === 1);
      await open(home);
      s = await st();
      check('a reload without the button: still the old version, and the button is there at once', s.v === v1 && await until(`!!document.querySelector('#update')`), JSON.stringify(s));
      await click('[data-act="new"]');
      check('…but not on other screens', await screen() === 'players' && await count('#update') === 0);
      await click('[data-act="go"][data-v="start"]');
      loaded = new Promise(r => { const h = ev => { const m = JSON.parse(ev.data); if (m.method === 'Page.loadEventFired') { ws.removeEventListener('message', h); r(); } }; ws.addEventListener('message', h); });
      await click('[data-act="update"]');
      await loaded;
      await sleep(300);
      s = await st();
      check('the button: the page reloads into the new version', s.v === '99.0.1' && s.screen === 'start' && s.controlled && !s.toast && !s.waiting, JSON.stringify(s));
      check('…and says nothing more about it: what is new was offered before the button', !s.updated && await js(`localStorage.getItem('hat.v1.ver')`) === '"99.0.1"', JSON.stringify(s));
      check('…and the copy of the old version is thrown away', s.caches === 'pickit /game/ 99.0.1', s.caches);
      await click('[data-act="go"][data-v="rules"]');
      check('…the rules name the new version', (await text('.ver')).includes('v99.0.1'), await text('.ver'));
      await click('[data-act="go"][data-v="start"]');

      // the site hands out the next worker a little earlier than the next page (its caches lag for a few minutes)
      site.sw = 2;
      await open(home);
      // the new worker has asked the server itself for its page, past the browser's cache, and got the old one
      const wanted = () => site.asked.some(u => u.includes('?v=99.0.2'));
      for (let i = 0; i < 200 && !wanted(); i++) await sleep(100);
      await until(`navigator.serviceWorker.getRegistration().then(r => !r.installing)`, 8000);
      s = await st();
      check('a worker ahead of its page takes no page of another version: nothing is offered', !s.toast && !s.waiting && s.v === '99.0.1' && s.caches === 'pickit /game/ 99.0.1' && wanted(), JSON.stringify(s));
      site.page = 2;
      await open(home);
      check('…and when the page is there, the next look brings it', await until(`!!document.querySelector('#update')`), JSON.stringify(await st()));
      // no button this time: the game is closed, and the next time it is opened the new version is simply there
      for (let i = 0; i < 6 && await version().catch(() => '') !== '99.0.2'; i++) { await open(home.replace('/game/', '/away')); await sleep(500); await open(home); }
      s = await st();
      check('without the button: closed and opened again, the game is the new version', s.v === '99.0.2' && s.caches === 'pickit /game/ 99.0.2' && !s.toast, JSON.stringify(s));
      check('…and it says so once, with what is new', s.updated && (await text('#updated span')).includes('99.0.2') && await count('#updated [data-act="whats-new"]') === 1, await text('#updated').catch(() => ''));
      await click('#updated [data-act="whats-new"]');
      check('…the notes of the versions since the one this phone saw last', await news() === '99.0.2: New in 99.0.2 | <b id="evil">tags</b> stay text' && await count('.sheet [data-act="update"]') === 0, await news());
      await click('.sheet [data-act="sheet-close"]');
      check('…read once, the line is gone', await count('#updated') === 0 && await js(`localStorage.getItem('hat.v1.ver')`) === '"99.0.2"');
      await open(home);
      check('…and does not come back', await screen() === 'start' && await count('#updated') === 0);

      // the browser has thrown the copy away, the worker is still there
      await js(`caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k))))`);
      await open(home);
      check('a lost copy: the page comes from the network and is kept again', await version() === '99.0.2' && await until(`caches.open('pickit /game/ 99.0.2').then(c => c.match(${JSON.stringify(home)})).then(r => !!r)`), JSON.stringify(await st()));
      site.offline = true;
      await open(home);
      check('…so the game opens without a network again', await screen() === 'start' && await version() === '99.0.2');
      await click('[data-act="new"]');
      const typeName = name => js(`(() => { const all = ${live('.inp')}; const el = all[all.length - 1]; el.value = ${JSON.stringify(name)}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await typeName('Ann'); await typeName('Bob');
      await click('#next');
      await click('[data-act="go"][data-v="settings"]');
      await click('[data-act="start-game"]');
      await click('[data-act="start-turn"]');
      check('…and a game is played with the dictionaries of the kept page', await screen() === 'turn' && (await text('.word')).trim().length > 0);
      check('no JavaScript errors on the way', errors.length === before, errors.slice(before).join(' | '));
    } finally { server.close(); server.closeAllConnections && server.closeAllConnections(); }
  }
  }
} catch (e) {
  failed++;
  console.log('  ✗ crash: ' + e.message);
  try { console.log('    screen: ' + await js(`document.getElementById('app').dataset.screen + ' | ' + (document.querySelector('.scr') || {}).className + ' | ' + [...document.querySelectorAll('[data-act]')].map(e => e.dataset.act).join(',')`)); } catch (err) { }
  if (errors.length) console.log('    page errors: ' + errors.join(' | '));
} finally {
  try { ws && ws.close(); } catch (e) { }
  if (chrome.exitCode === null) { const dead = new Promise(r => chrome.once('exit', r)); chrome.kill(); await Promise.race([dead, sleep(2000)]); }
  await sleep(150);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
console.log(`\nChecks: ${passed + failed}, passed: ${passed}, failed: ${failed}`);
process.exit(failed ? 1 : 0);
