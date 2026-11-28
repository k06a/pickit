// UI of the PICKIT game (the Hat word game). Already loaded above: core (core.js), texts (i18n.js), dictionaries (THEMES, DICTS).
// Design rules: colour = phase, emoji = who may speak; the whole turn is one ribbon; consequences are
// written on the control that causes them; no popup hints — screens explain themselves by structure.
const APP_URL = 'https://k06a.github.io/pickit/';
const AGES = THEMES.ages;
const E = {
  SPEAK: '\u{1F5E3}️', ZIP: '\u{1F910}', HAND: '\u{1F64B}', BELL: '\u{1F514}',
  PAUSE: '⏸️', PHONE: '\u{1F4F1}', NO: '\u{1F6AB}', DONE: '✅', TROPHY: '\u{1F3C6}',
  GLOBE: '\u{1F30D}', BOOKS: '\u{1F4DA}', HAT: '\u{1F3A9}', HANDS: '\u{1F91D}', TRASH: '\u{1F5D1}️', LOOP: '\u{1F501}',
};
// The double signal is drawn as two overlapping bells so it never looks like the single one
const BELL2 = '<span class="b2"><i>\u{1F514}</i><i>\u{1F514}</i></span>';
const COUNTS = {};
for (const id in DICTS) COUNTS[id] = DICTS[id].split('\n').filter(Boolean).length;

// ---------- storage (may be unavailable — then the game just remembers nothing) ----------
const Store = {
  get(k, d) { try { const v = localStorage.getItem('hat.v1.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('hat.v1.' + k, JSON.stringify(v)); } catch (e) { } },
  del(k) { try { localStorage.removeItem('hat.v1.' + k); } catch (e) { } },
};

// ---------- randomness ----------
function cryptoRng() {
  if (window.crypto && crypto.getRandomValues) { const b = new Uint32Array(1); return () => (crypto.getRandomValues(b), b[0] / 4294967296); }
  return Math.random;
}
const RNG = cryptoRng();
const newSeed = () => Math.floor(RNG() * 4294967296) >>> 0;

// ---------- state ----------
const DEFAULT_SETUP = { names: ['', '', '', ''], sel: null, wordLang: 'both', words: 40, explain: 60, extra: 10 };
const PRESETS = { words: [20, 30, 40, 60, 100], explain: [20, 30, 45, 60, 90], extra: [0, 5, 10, 15, 20] };
const RANGE = { words: [5, 300, 5], explain: [5, 300, 5], extra: [0, 60, 1] };
const MAX_GAMES = 5, MAX_SETUPS = 10;

const S = {
  screen: 'start',
  ui: Object.assign({ lang: (navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en', sound: true }, Store.get('ui', {})),
  setup: null,
  game: null,
  menu: false,
  custom: {},
  flash: false,
  popWord: null,
  autoPause: '',   // why the current pause started by itself: 'hidden' | 'back'
  undo: null,
  demo: null,      // demo mode keeps its saves in memory and never touches storage
  inputAt: 0,      // taps before this moment belong to the previous screen (double tap) and are ignored
  skipUndo: null,  // the last skipped turn, while it can still be undone
};

function defaultSel() {
  const have = Object.keys(DICTS);
  const mid = have.filter(id => id.endsWith('.12'));
  return mid.length ? mid : have;
}
function normalizeSetup(src) {
  const s = Object.assign({}, DEFAULT_SETUP, src || {});
  if (!Array.isArray(s.names) || s.names.length < 2) s.names = DEFAULT_SETUP.names.slice();
  s.names = s.names.slice(0, LIMITS.maxPlayers).map(n => String(n || ''));
  if (!Array.isArray(s.sel)) s.sel = defaultSel();
  s.sel = s.sel.filter(id => DICTS[id]);
  if (!['ru', 'en', 'both'].includes(s.wordLang)) s.wordLang = 'both';
  for (const k of ['words', 'explain', 'extra']) {
    const [lo, hi] = RANGE[k];
    if (!Number.isFinite(s[k])) s[k] = DEFAULT_SETUP[k];
    s[k] = Math.min(hi, Math.max(lo, Math.round(s[k])));
  }
  return s;
}
// "New game": defaults; remembered names are offered as tags, so start with two empty fields
function freshSetup() {
  return normalizeSetup({ names: nameMemory().length ? ['', ''] : DEFAULT_SETUP.names.slice(), sel: defaultSel() });
}
function nameMemory() {
  if (S.demo) return S.demo.names;
  const m = Store.get('names', null);
  return Array.isArray(m) ? m.filter(n => typeof n === 'string' && n.trim()) : [];
}

// ---------- saves: several unfinished games and previous setups ----------
const setupSig = s => JSON.stringify([normalizedNames(s.names), s.sel.slice().sort(), s.wordLang, s.words, s.explain, s.extra]);
function listGames() {
  if (S.demo) return S.demo.games;
  const list = Store.get('games', []);
  // a save must be playable, otherwise it is dropped
  return (Array.isArray(list) ? list : []).filter(g => g && g.v === 1 && !g.over && Array.isArray(g.players) && g.players.length >= 2
    && g.players.every(p => p && typeof p.name === 'string') && Array.isArray(g.words) && Array.isArray(g.hat) && g.hat.every(i => g.words[i])
    && Array.isArray(g.history) && (!g.turn || (g.players[g.turn.e] && g.players[g.turn.g] && (g.turn.word == null || g.words[g.turn.word]))));
}
function listSetups() {
  if (S.demo) return S.demo.setups;
  const list = Store.get('setups', []);
  return (Array.isArray(list) ? list : []).filter(s => s && Array.isArray(s.names) && Array.isArray(s.sel) && s.sel.some(id => DICTS[id]));
}
function putGames(list) { if (S.demo) S.demo.games = list; else Store.set('games', list.slice(0, MAX_GAMES)); }
function putSetups(list) { if (S.demo) S.demo.setups = list; else Store.set('setups', list.slice(0, MAX_SETUPS)); }
function saveGame() {
  const g = S.game;
  if (!g) return;
  g.id = g.id || g.seed;
  const others = listGames().filter(x => x.id !== g.id);
  putGames(g.over ? others : [Object.assign({}, g, { savedAt: Date.now() })].concat(others));
}
function rememberSetup(st) {
  const sig = setupSig(st);
  putSetups([Object.assign({}, st, { id: sig, savedAt: Date.now() })].concat(listSetups().filter(s => s.id !== sig)));
}
// One-time move from the single "game"/"setup" saves of earlier versions
function migrateSaves() {
  const g = Store.get('game', null), s = Store.get('setup', null);
  if (g && g.v === 1 && !g.over) { g.id = g.id || g.seed; Store.set('games', [g].concat(listGames().filter(x => x.id !== g.id))); }
  if (s && Array.isArray(s.names) && Array.isArray(s.sel)) { const n = normalizeSetup(s); Store.set('setups', [Object.assign(n, { id: setupSig(n), savedAt: Date.now() })].concat(listSetups())); }
  Store.del('game'); Store.del('setup');
}

// ---------- texts ----------
function t(key, vars) {
  const L = TEXT[S.ui.lang] || TEXT.ru;
  let s = L[key] !== undefined ? L[key] : (TEXT.ru[key] !== undefined ? TEXT.ru[key] : key);
  if (vars) s = String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));
  return s;
}
const pl = (n, formsKey) => n + '\u00A0' + plural(S.ui.lang, n, (TEXT[S.ui.lang] || TEXT.ru)[formsKey]);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const up = s => String(s).toLocaleUpperCase(S.ui.lang === 'ru' ? 'ru' : 'en');
const themeName = th => (S.ui.lang === 'en' ? THEME_EN[th.id] : th.short) || th.title;
const groupName = gr => (S.ui.lang === 'en' ? gr.en : gr.title);
const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const emo = c => `<i class="e">${c}</i>`;

function normalizedNames(names) {
  return playerNames(names, i => t('playerN', { n: i + 1 }));
}
// Indexes of filled-in fields whose names repeat (case-insensitive); empty fields never conflict
function dupIndexes(names) {
  const norm = names.map(n => n.trim().toLocaleLowerCase());
  const bad = new Set();
  norm.forEach((n, i) => { if (n) norm.forEach((m, j) => { if (i !== j && n === m) bad.add(i); }); });
  return bad;
}

let poolCache = { key: '', size: 0 };
function poolSize(sel) {
  const key = sel.slice().sort().join(',');
  if (poolCache.key !== key) poolCache = { key, size: buildPool(DICTS, sel).length };
  return poolCache.size;
}

// Expected length of a game for the settings screen. The pace (words per minute of explaining)
// is learned from finished games on this phone; 4 per minute until then.
function estimate(st) {
  const words = Math.min(st.words, poolSize(st.sel)) || 0;
  const pace = Math.max(1, Number(Store.get('pace', 4)) || 4);
  const perTurn = Math.max(1, pace * st.explain / 60);
  const turns = Math.max(1, Math.ceil(words / perTurn));
  const minutes = Math.max(1, Math.round(turns * (st.explain + st.extra + 25) / 60));
  const n = normalizedNames(st.names).length;
  const lo = Math.floor(turns / n), hi = Math.ceil(turns / n);
  const each = lo === hi ? pl(lo, 'timesForms') : `${lo}–${pl(hi, 'timesForms')}`;
  return t('cons', { t: pl(turns, 'turnForms'), m: minutes, e: each });
}
function learnPace(g) {
  const turns = g.history.length, guessed = guessedCount(g);
  if (S.demo || turns < 2 || !g.explainSec) return;
  const pace = guessed / turns * 60 / g.explainSec;
  const old = Number(Store.get('pace', pace)) || pace;
  Store.set('pace', Math.round((old * 0.5 + pace * 0.5) * 10) / 10);
}

// ---------- sound, vibration, screen ----------
function vib(p) { if (S.ui.sound) try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } }
const Snd = {
  ctx: null,
  unlock() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state !== 'running') this.ctx.resume();
    } catch (e) { }
  },
  tone(f, d, v = 0.3, at = 0, type = 'sine') {
    if (!S.ui.sound || !this.ctx) return;
    try {
      const c = this.ctx, t0 = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + d + 0.05);
    } catch (e) { }
  },
  // iOS: the default (ambient) audio session is muted by the Ring/Silent switch, but turn signals must be heard.
  // 'playback' pauses other apps' music, so it is used only while a turn is running.
  session(on) {
    try { if (navigator.audioSession) navigator.audioSession.type = on ? 'playback' : 'auto'; } catch (e) { }
    if (!on && this.ctx && this.ctx.state === 'running') try { this.ctx.suspend(); } catch (e) { }
  },
  start() { this.tone(523, 0.14, 0.25); this.tone(784, 0.22, 0.25, 0.12); },
  tick() { this.tone(1400, 0.05, 0.12, 0, 'square'); },
  guessed() { this.tone(988, 0.1, 0.25); this.tone(1319, 0.18, 0.25, 0.08); },
  signal() { this.tone(880, 0.6, 0.5, 0, 'triangle'); this.tone(1760, 0.4, 0.12); vib(300); },
  double() { this.tone(660, 0.4, 0.5, 0, 'triangle'); this.tone(660, 0.5, 0.5, 0.5, 'triangle'); vib([250, 150, 250]); },
};
const Wake = {
  lock: null, want: false, pending: false,
  async sync(want) {
    this.want = want;
    try {
      if (want && !this.lock && !this.pending && !document.hidden && navigator.wakeLock) {
        this.pending = true;
        const l = await navigator.wakeLock.request('screen');
        this.pending = false;
        if (!this.want) { l.release(); return; } // no longer needed while the request was pending
        this.lock = l;
        l.addEventListener('release', () => { if (this.lock === l) this.lock = null; });
      } else if (!want && this.lock) {
        const l = this.lock; this.lock = null; await l.release();
      }
    } catch (e) { this.pending = false; }
  },
};

// Endless confetti on the results screen: one canvas, ~70 pieces, runs only while visible
const Confetti = {
  cv: null, ctx: null, parts: [], raf: 0, on: false, w: 0, h: 0, dpr: 1, last: 0,
  colors: ['#F5B82E', '#C7362F', '#187A41', '#3B6FD8', '#E86FB0', '#7A4FD0'],
  sync(on) {
    this.on = on && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (this.on && !this.raf && !document.hidden) this.start();
    if (!this.on && this.cv) { cancelAnimationFrame(this.raf); this.raf = 0; this.cv.style.display = 'none'; }
  },
  piece(top) {
    const r = Math.random;
    return { x: r() * this.w, y: top ? -20 - r() * this.h * 0.3 : r() * this.h, s: 6 + r() * 7, k: 0.4 + r() * 0.6,
      vy: 40 + r() * 70, sway: 20 + r() * 40, ph: r() * 6.3, rot: r() * 6.3, vr: (r() - 0.5) * 6, c: this.colors[Math.floor(r() * this.colors.length)] };
  },
  start() {
    if (!this.cv) {
      this.cv = document.createElement('canvas');
      this.cv.id = 'confetti';
      this.cv.setAttribute('aria-hidden', 'true');
      document.body.appendChild(this.cv);
      this.ctx = this.cv.getContext('2d');
    }
    this.cv.style.display = 'block';
    this.resize();
    if (!this.parts.length) for (let i = 0; i < 70; i++) this.parts.push(this.piece(false));
    this.last = performance.now();
    this.raf = requestAnimationFrame(t => this.frame(t));
  },
  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  },
  frame(now) {
    this.raf = 0;
    if (!this.on || document.hidden) return;
    const dt = Math.min(0.05, (now - this.last) / 1000), c = this.ctx;
    this.last = now;
    if (this.cv.width !== Math.round(window.innerWidth * this.dpr)) this.resize();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      p.y += p.vy * dt; p.ph += dt * 2; p.rot += p.vr * dt;
      if (p.y > this.h + 20) { this.parts[i] = this.piece(true); continue; }
      c.save();
      c.translate(p.x + Math.sin(p.ph) * p.sway, p.y);
      c.rotate(p.rot);
      c.scale(1, Math.cos(p.ph * 1.7) * p.k + 0.15); // flutter
      c.fillStyle = p.c;
      c.globalAlpha = 0.9;
      c.fillRect(-p.s / 2, -p.s * 0.35, p.s, p.s * 0.7);
      c.restore();
    }
    this.raf = requestAnimationFrame(t => this.frame(t));
  },
};

// ---------- markup snippets ----------
const HAT = cls => `<svg class="${cls || ''}" aria-hidden="true"><use href="#hat"/></svg>`;
const soundBtn = () => `<button class="ic" data-act="sound" aria-label="${t('sound')}"><svg><use href="#${S.ui.sound ? 'snd' : 'sndoff'}"/></svg></button>`;
const iconBtn = (act, inner, label, v) => `<button class="ic" data-act="${act}"${v ? ` data-v="${v}"` : ''} aria-label="${esc(label || act)}">${inner}</button>`;
const PAUSE_ICON = '<i></i><i></i>';
const SP = '<span class="sp"></span>';
function top(left, title, sub) {
  return `<div class="top">${left}<div class="tt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${soundBtn()}</div>`;
}
// The turn ribbon: explain part, 🔔, answer-only part, double bell; the cursor shows "we are here"
function ribbon(mainS, extraS, pos, opts) {
  const o = opts || {}, total = mainS + extraS, p = Math.min(1, Math.max(0, pos / total)) * 100;
  const extra = extraS ? `<i class="o${o.pulse ? ' pulse' : ''}" style="flex:${extraS}"></i>` : '';
  const bell = extraS ? `<span class="mk" style="left:${(mainS / total * 100).toFixed(1)}%">\u{1F514}</span>` : '';
  return `<div class="rib" aria-hidden="true"><i class="g" style="flex:${mainS}"></i>${extra}`
    + `<span class="past" id="past" style="width:${p.toFixed(1)}%"></span>${bell}<span class="mk end" style="left:100%">${BELL2}</span>`
    + `<span class="stop${o.stop ? ' on' : ''}"></span><span class="cur" id="cur" style="left:${p.toFixed(1)}%"></span></div>`;
}
function band(color, icon, title, clock, rib, extraCls) {
  const clk = clock == null ? '' : `<div class="clock" id="clock">${clock}</div>`;
  return `<div class="band ${color} ${extraCls || ''}"><div class="band-row"><div class="band-t">${emo(icon)}<span>${title}</span></div>${clk}</div>${rib || ''}</div>`;
}
// The turn as a legend: [🗣️🙋 60 s] 🔔 [🤐🙋 10 s] 🔔🔔 [🤐🤐 yes/no?]
function legend(mainS, extraS) {
  const g = `<div class="lc g">${emo(E.SPEAK)}${emo(E.HAND)}<br>${t('sec', { s: mainS })}</div>`;
  const o = extraS ? `<span class="sg">${E.BELL}</span><div class="lc o">${emo(E.ZIP)}${emo(E.HAND)}<br>${t('sec', { s: extraS })}</div>` : '';
  const r = `<span class="sg">${BELL2}</span><div class="lc r">${emo(E.ZIP)}${emo(E.ZIP)}<br>${t('yesNo')}</div>`;
  return `<div class="legend3 ${extraS ? '' : 'two'}" id="legend">${g}${o}${r}</div>`;
}
const role = (kind, icon, name, status) =>
  `<div class="role ${kind}">${emo(icon)}<div><div class="nm">${esc(name)}</div><div class="st">${status}</div></div></div>`;
const roles = (a, b) => `<div class="roles">${a}${b}</div>`;
function wordParts(w, lang) {
  if (lang === 'en') return [['en', w.en]];
  if (lang === 'ru') return [['ru', w.ru]];
  return [['ru', w.ru], ['en', w.en]];
}
function cardHtml(w, lang, pop) {
  const parts = wordParts(w, lang);
  return `<div class="wordcard ${pop ? 'pop' : ''}" id="card">${parts.map(([l, s]) =>
    `<div class="lang">${parts.length > 1 ? `<span class="lg">${l.toUpperCase()}</span>` : ''}<div class="word" lang="${l}">${esc(s)}</div></div>`).join('')}</div>`;
}
const hatMeta = n => `<span>${HAT()} ${t('inHat', { n: `<b>${n}</b>` })}</span>`;
const MEDALS = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];
const FLOWERS = ['\u{1F338}', '\u{1F33C}', '\u{1F337}', '\u{1F33B}', '\u{1F33A}'];
const medal = (place, i) => MEDALS[place - 1] || FLOWERS[i % FLOWERS.length];

// Time to the next signal and its icon, for the pause screen
function untilNext(g, ph) {
  return `${fmt(ph.left)}<small>${t('until')} ${ph.phase === 'main' && g.extraSec ? E.BELL : BELL2}</small>`;
}

// ---------- screens ----------
const SCREENS = {
  start() {
    const L = S.ui.lang, games = listGames(), setups = listSetups();
    // Saves can be deleted: swipe left on touch screens, ✕ with a mouse; an undo toast follows
    const item = (kind, id, cls, act, title, sub) => `<div class="swipe" data-kind="${kind}" data-id="${esc(id)}"><div class="swipe-bg" aria-hidden="true">${emo(E.TRASH)}${t('delete')}</div>`
      + `<button class="btn sv ${cls}" data-act="${act}" data-id="${esc(id)}"><b>${title}</b><small>${esc(sub)}</small></button>`
      + `<button class="del" data-act="del-save" data-kind="${kind}" data-id="${esc(id)}" aria-label="${esc(t('deleteLabel'))}">✕</button></div>`;
    const items = games.map(g => item('game', g.id, 'go', 'continue', t('continueItem'),
      t('continueSub', { n: g.turn ? g.turn.no : turnNo(g), h: hatAfterTurn(g), names: g.players.map(p => p.name).join(', ') })))
      .concat(setups.map(s => item('setup', s.id, '', 'repeat', t('repeatItem'),
        t('setupSub', { d: pl(s.sel.filter(id => DICTS[id]).length, 'dictForms'), w: s.words, names: normalizedNames(s.names).join(', ') }))));
    const saves = items.length ? `<div class="lbl">${t('saved')}</div><div class="saves ${items.length > 2 ? 'more' : ''}">${items.join('')}</div>` : '';
    const toast = S.undo ? `<div class="toast" role="status"><span>${t(S.undo.kind === 'game' ? 'deletedGame' : 'deletedSetup')}</span><button data-act="undo">${t('undo')}</button></div>` : '';
    return `<div class="scr start">
      <div class="top wide"><span class="seg"><button data-act="ui-lang" data-v="ru" class="${L === 'ru' ? 'on' : ''}">RU</button><button data-act="ui-lang" data-v="en" class="${L === 'en' ? 'on' : ''}">EN</button></span><span></span>${soundBtn()}</div>
      <div class="grow col">${HAT('hat-xl')}<h1 class="logo">${t('appName')}</h1><p class="tag">${t('tagline')}</p></div>
      <div class="foot"><button class="btn ink" data-act="new">${t('newGame')}</button>${saves}${toast}<button class="link" data-act="go" data-v="rules">${t('howTo')}</button></div>
    </div>`;
  },

  players() {
    const names = S.setup.names, memory = nameMemory();
    const dups = dupIndexes(names);
    const rows = names.map((n, i) => `<div class="prow"><i>${i + 1}</i><input class="inp ${dups.has(i) ? 'bad' : ''}" data-i="${i}" value="${esc(n)}" placeholder="${esc(t('playerN', { n: i + 1 }))}" maxlength="${LIMITS.maxName}" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="${i < names.length - 1 ? 'next' : 'done'}"><button class="x" data-act="del-player" data-i="${i}" aria-label="${esc(t('removePlayer', { n: i + 1 }))}" ${names.length <= LIMITS.minPlayers ? 'disabled' : ''}>✕</button></div>`).join('');
    return `<div class="scr">
      ${top(iconBtn('go', '←', t('back'), 'start'), t('playersTitle'), t('step', { a: 1 }))}
      <div class="body">
        <p class="lhead">${t('circleHead')}</p>
        <div class="circlelist">${rows}</div>
        <p class="backto">${t('backTo1', { n: names.length })}</p>
        <button class="btn sm ghost" data-act="add-player" ${names.length >= LIMITS.maxPlayers ? 'disabled' : ''}>${t('add')}</button>
        ${memory.length ? `<div class="lbl">${t('knownNames')}</div><div class="tags">${memory.map(n => `<span class="ntag ${hasName(names, n) ? 'on' : ''}" data-n="${esc(n)}"><button class="tx" data-act="tag" data-n="${esc(n)}">${esc(n)}</button><button class="xx" data-act="forget" data-n="${esc(n)}" aria-label="${esc(t('forget'))} ${esc(n)}">✕</button></span>`).join('')}</div>` : ''}
      </div>
      <div class="foot">
        <p class="fnote" id="pcount">${t('playersFoot', { n: pl(normalizedNames(names).length, 'playersForms') })}</p>
        <p class="err" id="dup" ${dups.size ? '' : 'hidden'}>${t('dupNames')}</p>
        <button class="btn ink" data-act="to-dicts" id="next" ${dups.size ? 'disabled' : ''}>${t('nextDicts')}</button>
      </div>
    </div>`;
  },

  dicts() {
    const sel = new Set(S.setup.sel);
    const head = `<div class="gr h"><span class="all">${t('topic')}</span>${AGES.map(a => `<button class="agecol" data-act="col" data-age="${a}">${a}+</button>`).join('')}</div>`;
    const groups = (THEMES.groups || [{ id: '', title: '', en: '' }]).map(gr => {
      const themes = THEMES.themes.filter(th => (th.group || '') === gr.id && AGES.some(a => DICTS[th.id + '.' + a]));
      if (!themes.length) return '';
      const rows = themes.map(th => {
        const cells = AGES.map(a => {
          const id = th.id + '.' + a;
          if (!DICTS[id]) return '<span class="bx none"></span>';
          return `<button class="bx ${sel.has(id) ? 'on' : ''}" data-act="cell" data-id="${id}" aria-label="${esc(themeName(th))} ${a}+"></button>`;
        }).join('');
        return `<div class="gr"><button class="th" data-act="row" data-theme="${th.id}">${emo(th.emoji)}${esc(themeName(th))}</button>${cells}</div>`;
      }).join('');
      return (gr.id ? `<div class="gr gh"><button class="th" data-act="group" data-group="${gr.id}">${emo(gr.emoji)}${esc(groupName(gr))}</button></div>` : '') + rows;
    }).join('');
    const words = poolSize(S.setup.sel);
    return `<div class="scr">
      ${top(iconBtn('go', '←', t('back'), 'players'), t('dictsTitle'), t('step', { a: 2 }))}
      <div class="sum top"><span>${t('selected', { k: pl(S.setup.sel.length, 'dictForms'), n: pl(words, 'wordForms') })}</span><button class="link" data-act="clear">${t('clear')}</button></div>
      <div class="body"><div class="dgrid">${head}${groups}</div></div>
      <div class="foot">
        <button class="btn ink" data-act="go" data-v="settings" ${S.setup.sel.length ? '' : 'disabled'}>${S.setup.sel.length ? t('nextSettings') : t('needDict')}</button>
      </div>
    </div>`;
  },

  settings() {
    const st = S.setup;
    const size = poolSize(st.sel);
    const chips = (key) => {
      const v = st[key], presets = PRESETS[key], isCustom = !presets.includes(v), open = !!S.custom[key];
      const btns = presets.map(p => `<button class="chip ${v === p && !open ? 'on' : ''}" data-act="set" data-k="${key}" data-v="${p}">${key === 'extra' && p === 0 ? t('none') : p}</button>`).join('');
      const cust = `<button class="chip ${isCustom || open ? 'on' : ''}" data-act="custom" data-k="${key}">${isCustom && !open ? v : t('custom')}</button>`;
      const step = open ? `<div class="stepper"><button class="chip" data-act="step" data-k="${key}" data-d="-1">−</button><b>${v}</b><button class="chip" data-act="step" data-k="${key}" data-d="1">+</button></div>` : '';
      return `<div class="chips">${btns}${cust}</div>${step}`;
    };
    const wl = st.wordLang;
    return `<div class="scr">
      ${top(iconBtn('go', '←', t('back'), 'dicts'), t('settingsTitle'), t('step', { a: 3 }))}
      <div class="dsum top">${emo(E.BOOKS)}<div><b>${pl(st.sel.length, 'dictForms')}</b><br>${t('wordsCard', { n: pl(size, 'wordForms') })}</div><button class="link" data-act="go" data-v="dicts">${t('change')}</button></div>
      <div class="body">
        <div class="lbl">${emo(E.GLOBE)}${t('wordLang')}</div>
        <div class="chips c3"><button class="chip ${wl === 'ru' ? 'on' : ''}" data-act="wlang" data-v="ru">${t('langRu')}</button><button class="chip ${wl === 'en' ? 'on' : ''}" data-act="wlang" data-v="en">${t('langEn')}</button><button class="chip ${wl === 'both' ? 'on' : ''}" data-act="wlang" data-v="both">${t('langBoth')}</button></div>
        <div class="lbl">${emo(E.HAT)}${t('wordsInHat')}</div>
        ${chips('words')}
        ${st.words > size ? `<p class="hint">${t('onlyWords', { n: pl(size, 'wordForms') })}</p>` : ''}
        <div class="lbl"><span class="dot g"></span>${emo(E.SPEAK)}${t('explainTime')}</div>
        ${chips('explain')}
        <div class="lbl"><span class="dot o"></span>${emo(E.BELL)}${t('extraTime')}</div>
        ${chips('extra')}
        ${legend(st.explain, st.extra)}
      </div>
      <div class="foot"><div class="cons" id="cons">${estimate(st)}</div><button class="btn ink" data-act="start-game" ${size ? '' : 'disabled'}>${t('startGame')}</button></div>
    </div>`;
  },

  handoff() {
    const g = S.game, P = g.players, { e, g: gu } = pairFor(g, g.t);
    return `<div class="scr dark handoff">
      ${top(iconBtn('menu', '≡', t('menu')), t('turn', { n: turnNo(g) }))}
      ${band('grey', E.PAUSE, t('timeStopped'), fmt(mainMs(g)), ribbon(g.explainSec, g.extraSec, 0))}
      ${legend(g.explainSec, g.extraSec)}
      <div class="spot"><div class="circle"><div class="hatn"><svg viewBox="0 0 200 150" role="img" aria-label="${t('inHat', { n: g.hat.length })}"><use href="#hat"/><text x="100" y="88" text-anchor="middle" font-size="${String(g.hat.length).length > 2 ? 38 : 46}" font-weight="900" fill="#F5B82E">${g.hat.length}</text></svg></div></div></div>
      <p class="over">${emo(E.PHONE)}${t('phoneTo')}</p>
      <h2 class="bigname">${esc(P[e].name)}</h2>
      <p class="answer">${emo(E.HAND)} ${t('answering')} <b>${esc(up(P[gu].name))}</b></p>
      <p class="ruleline">${emo(E.NO)} ${t('rulesLine')}</p>
      <button class="btn gold" data-act="start-turn">${esc(t('imStart', { name: up(P[e].name) }))}</button>
      ${S.skipUndo ? `<div class="toast" role="status"><span>${t('skipped', { name: esc(S.skipUndo.name) })}</span><button data-act="unskip">${t('undo')}</button></div>`
        : `<button class="link mut" data-act="skip-turn">${t('skipTurn')}</button>`}
    </div>`;
  },

  turn() {
    const g = S.game, tr = g.turn, P = g.players, ex = P[tr.e].name, gu = P[tr.g].name;
    const now = Date.now(), ph = phaseOf(g, now), pos = elapsed(tr, now) / 1000;
    if (tr.paused) {
      const note = S.autoPause ? `<p class="ruleline">${t(S.autoPause === 'back' ? 'autoBack' : 'autoHidden')}</p>` : '';
      return `<div class="scr turn dark paused">
        ${top(SP, t('turn', { n: tr.no }))}
        ${band('grey', E.PAUSE, t('paused'), untilNext(g, ph), ribbon(g.explainSec, g.extraSec, pos))}
        <p class="answer">${t('resumeTo')} ${emo(E.SPEAK)} <b>${esc(up(ex))}</b> → ${emo(E.HAND)} <b>${esc(up(gu))}</b></p>
        ${note}
        <div class="wordcard closed">${HAT()}<p>${t('wordHidden')}</p></div>
        <div class="acts"><button class="btn gold" data-act="resume">${t('resumeTurn')}</button>
        <div class="pair"><button class="btn sm ghost" data-act="end-turn">${t('endTurn')}</button><button class="btn sm ghost" data-act="end-game">${t('endGame')}</button></div>
        <button class="link" data-act="go" data-v="start">${t('toMenu')}</button></div>
      </div>`;
    }
    const key = phaseKey(g, ph);
    S.phaseKey = key;
    const w = g.words[tr.word];
    const pop = S.popWord !== tr.word;
    S.popWord = tr.word;
    const flash = S.flash ? 'flash' : '';
    S.flash = false;
    const guessed = tr.log.filter(r => r.ok).length;
    if (ph.phase === 'main') {
      const hurry = key === 'main-h';
      return `<div class="scr turn">
        ${top(iconBtn('pause', PAUSE_ICON, t('pauseBtn')), t('turn', { n: tr.no }))}
        ${band('green', E.SPEAK, t('explainNow'), fmt(ph.left), ribbon(g.explainSec, g.extraSec, pos, { pulse: hurry }), (hurry ? 'hurry ' : '') + flash)}
        ${roles(role('ok', E.SPEAK, ex, t('talks')), role('ok', E.HAND, gu, t('answers')))}
        ${cardHtml(w, g.wordLang, pop)}
        <div class="meta"><span>${t('guessedN', { n: guessed })}</span>${hatMeta(g.hat.length)}</div>
        <div class="actions"><button class="btn ok" data-act="guess">${t('gotIt')}</button></div>
      </div>`;
    }
    if (ph.phase === 'extra') {
      return `<div class="scr turn t-orange">
        ${top(iconBtn('pause', PAUSE_ICON, t('pauseBtn')), t('turn', { n: tr.no }))}
        ${band('orange', E.BELL, t('quietAnswer'), fmt(ph.left), ribbon(g.explainSec, g.extraSec, pos), flash)}
        ${roles(role('no', E.ZIP, ex, t('noTalk')), role('ok', E.HAND, gu, t('answers')))}
        ${cardHtml(w, g.wordLang, pop)}
        <div class="meta"><span>${t('guessedN', { n: guessed })}</span>${hatMeta(g.hat.length)}</div>
        <div class="actions"><button class="btn ok" data-act="guess">${t('gotIt')}<small>${t('andTurnEnds')}</small></button></div>
      </div>`;
    }
    return `<div class="scr turn t-red">
      ${top(SP, t('turn', { n: tr.no }))}
      ${band('red', BELL2, t('timeUp'), fmt(0), ribbon(g.explainSec, g.extraSec, g.explainSec + g.extraSec, { stop: true }), flash)}
      ${roles(role('no', E.ZIP, ex, t('noTalk')), role('no', E.ZIP, gu, t('noAnswer')))}
      ${cardHtml(w, g.wordLang, pop)}
      <p class="ask">${t('didGuess', { name: esc(up(gu)) })}</p>
      <div class="actions yn"><button class="btn no" data-act="answer" data-v="0">${t('no')}<small>${t('noSub')}</small></button><button class="btn ok" data-act="answer" data-v="1">${t('yes')}<small>${t('yesSub')}</small></button></div>
    </div>`;
  },

  summary() {
    const g = S.game, tr = g.turn, P = g.players, n = P.length;
    const ok = tr.log.filter(r => r.ok).length;
    const hatN = hatAfterTurn(g);
    const rows = tr.log.map((r, i) => {
      const w = g.words[r.w];
      const main = g.wordLang === 'en' ? w.en : w.ru;
      const second = g.wordLang === 'both' ? `<small>${esc(w.en)}</small>` : '';
      return `<button class="row" data-act="toggle" data-i="${i}"><span>${esc(main)}${second}</span><span class="pill ${r.ok ? 'ok' : 'back'}">${r.ok ? t('okPill') : t('backPill')}</span></button>`;
    }).join('');
    let next, btn;
    if (hatN === 0) {
      next = `<p class="next"><b>${t('hatEmpty')}</b></p>`;
      btn = `<button class="btn ink" data-act="confirm">${t('toResults')}</button>`;
    } else {
      // Who is next, in the same role cards as on the phone handoff, and the round as a chain
      const nt = g.t + 1, np = pairFor(g, nt), start = nt - (nt % n);
      const done = new Set();
      for (let k = start; k < nt; k++) done.add(pairFor(g, k).e);
      const first = pairFor(g, start).e;
      const chain = Array.from({ length: n }, (_, i) => (first + i) % n).map(i => {
        const cls = i === np.e ? 'next' : done.has(i) ? 'done' : '';
        const mark = i === np.e ? `${E.PHONE} ` : done.has(i) ? '✓ ' : '';
        return `<span class="tk ${cls}">${mark}${esc(P[i].name)}</span>`;
      }).join('<b>→</b>') + '<b>↩</b>';
      next = `<div class="round"><h4>${t('nextTurn')}</h4>
        ${roles(role('wait nx', E.SPEAK, P[np.e].name, t('explains')), role('wait na', E.HAND, P[np.g].name, t('answers')))}
        <div class="track">${chain}</div>
        <p class="trk">${t('roundLine', { r: Math.floor(nt / n) + 1, d: nt % n, n, h: hatN })}</p></div>`;
      btn = `<button class="btn ink" data-act="confirm">${esc(t('passTo', { name: up(P[np.e].name) }))}</button>`;
    }
    return `<div class="scr">
      ${top(SP, t('summaryTitle', { n: tr.no }))}
      ${band('ink', E.DONE, t('turnOver'))}
      ${roles(`<div class="role pts">${emo(E.SPEAK)}<div><div class="nm">${esc(P[tr.e].name)}</div><div class="st">+${ok}</div></div></div>`,
              `<div class="role pts">${emo(E.HAND)}<div><div class="nm">${esc(P[tr.g].name)}</div><div class="st">+${ok}</div></div></div>`)}
      <div class="body">
        ${rows ? `<div class="list">${rows}</div><p class="fnote">${t('fixHint')}</p>` : `<p class="fnote">${t('noWords')}</p>`}
        ${next}
      </div>
      <div class="foot">${btn}</div>
    </div>`;
  },

  results() {
    const g = S.game, r = ranking(g);
    const maxEx = Math.max(...r.map(p => p.ex)), maxGu = Math.max(...r.map(p => p.gu));
    const winners = r.filter(p => p.place === 1);
    const guessed = guessedCount(g);
    let head;
    if (g.players.length === 2) head = `<p class="over">${emo(E.HANDS)}${t('together')}</p><h2>${pl(guessed, 'wordForms')}</h2>`;
    else if (winners.length > 1) head = `<p class="over">${emo(E.TROPHY)}${t('tie')}</p><h2>${winners.map(p => esc(p.name)).join(', ')}</h2>`;
    else head = `<p class="over">${emo(E.TROPHY)}${t('firstPlace')}</p><h2>${esc(winners[0].name)}</h2>`;
    const rows = r.map((p, i) => `<div class="tr"><i class="md" aria-label="${p.place}">${medal(p.place, i)}</i><b>${esc(p.name)}<span class="turns">${pl(p.turns, 'turnForms')}</span></b><span>${p.ex === maxEx && maxEx > 0 ? `<span class="mx">${p.ex}</span>` : p.ex}</span><span>${p.gu === maxGu && maxGu > 0 ? `<span class="mx">${p.gu}</span>` : p.gu}</span><strong>${p.total}</strong></div>`).join('');
    // Honest about unequal turns: different scores may come from fewer turns, not from playing worse
    const maxT = Math.max(...r.map(p => p.turns)), fewer = r.filter(p => p.turns < maxT);
    let fair = '';
    if (fewer.length) {
      const diffs = new Set(fewer.map(p => maxT - p.turns));
      fair = diffs.size === 1 ? t('fairNote', { names: fewer.map(p => esc(p.name)).join(', '), d: pl([...diffs][0], 'turnForms') }) : t('fairGeneric');
    }
    const sub = t('gameSub', { w: pl(guessed, 'wordForms'), t: pl(g.history.length, 'turnForms') });
    return `<div class="scr">
      ${top(iconBtn('go', '<svg><use href="#home"/></svg>', t('toMenu'), 'start'), t('gameOver'), sub)}
      <div class="body">
        <div class="grow col win">${HAT()}${head}</div>
        <div class="table"><div class="tr h"><i></i><b class="tl">${t('player')}</b><span>${emo(E.SPEAK)}</span><span>${emo(E.HAND)}</span><span class="tl">${t('total')}</span></div>${rows}</div>
        ${fair ? `<p class="tnote">${fair}</p>` : ''}
        <p class="tnote">${t('legend')}${g.hat.length ? ' · ' + t('leftInHat', { n: g.hat.length }) : ''}</p>
      </div>
      <div class="foot">
        <button class="btn ink" data-act="repeat">${t('repeat')}<small>${t('repeatSame')}</small></button>
        <button class="btn ghost" data-act="new">${t('newGame')}</button>
      </div>
    </div>`;
  },

  rules() {
    const st = S.setup || normalizeSetup(listSetups()[0] || {});
    return `<div class="scr">
      ${top(iconBtn('go', '←', t('back'), 'start'), t('rulesTitle'))}
      <div class="body">
        <div class="step w">${emo(E.PHONE)}<div><b>${t('r1t')}</b>${t('r1')}</div></div>
        <div class="step g">${emo(E.SPEAK)}<div><b>${t('r2t', { s: st.explain })}</b>${t('r2')}</div></div>
        ${st.extra ? `<p class="conn">${emo(E.BELL)} ${t('signal')}</p>
        <div class="step o">${emo(E.ZIP)}<div><b>${t('r3t', { s: st.extra })}</b>${t('r3')}</div></div>` : ''}
        <p class="conn">${emo(BELL2)} ${t('double')}</p>
        <div class="step r"><i class="e b2w">${BELL2}</i><div><b>${t('r4t')}</b>${t('r4')}</div></div>
        <div class="step k">${emo(E.DONE)}<div><b>${t('r5t')}</b>${t('r5')}</div></div>
        <p class="loop">${emo(E.LOOP)} ${t('loop')}</p>
        <div class="rules light"><p>${emo(E.NO)}<span>${t('cant')}</span></p><p>${emo(E.HAT)}<span>${t('stays')}</span></p></div>
        <div class="note">${t('points')}</div>
      </div>
      <div class="foot"><button class="btn ink" data-act="go" data-v="start">${t('gotItBtn')}</button></div>
    </div>`;
  },
};

function menuHtml() {
  if (S.menu === 'end') return `<div class="overlay" data-act="menu-close"><div class="sheet" data-act="noop">
    <h3>${t('confirmEnd')}</h3>
    <button class="btn ink" data-act="end-yes">${t('endYes')}</button>
    <button class="btn ghost" data-act="menu-close">${t('backToGame')}</button>
  </div></div>`;
  return `<div class="overlay" data-act="menu-close"><div class="sheet" data-act="noop">
    <h3>${t('menu')}</h3>
    <button class="btn ink" data-act="menu-close">${t('backToGame')}</button>
    <button class="btn ghost" data-act="end-game">${t('endGame')}</button>
    <button class="btn ghost" data-act="go" data-v="start">${t('toMenu')}</button>
  </div></div>`;
}

// ---------- rendering ----------
const root = document.getElementById('app');
const GAME_SCREENS = new Set(['handoff', 'turn', 'summary']);

function render() {
  const fn = SCREENS[S.screen] || SCREENS.start;
  const same = root.dataset.screen === S.screen;
  const prevBody = root.querySelector('.body'), prevScr = root.querySelector('.scr');
  const keepBody = same && prevBody ? prevBody.scrollTop : 0, keepScr = same && prevScr ? prevScr.scrollTop : 0;
  root.innerHTML = fn() + (S.menu ? menuHtml() : '');
  root.dataset.screen = S.screen;
  const body = root.querySelector('.body'), scr = root.querySelector('.scr');
  if (body && keepBody) body.scrollTop = keepBody;
  if (scr && keepScr) scr.scrollTop = keepScr; // phones held sideways scroll the whole screen
  fitWords();
  fitName();
  Confetti.sync(S.screen === 'results');
  hintSwipe();
  Wake.sync(GAME_SCREENS.has(S.screen));
  Snd.session(S.ui.sound && S.screen === 'turn' && !!S.game && !!S.game.turn && !S.game.turn.paused && !S.game.turn.done);
  // keep the browser bar the colour of the screen (dark handoff and pause, orange and red phases)
  const tc = document.querySelector('meta[name=theme-color]');
  if (tc && scr) tc.content = getComputedStyle(scr).backgroundColor;
  schedule();
}

function go(screen) {
  if (screen !== 'start') S.undo = null;
  if (screen !== 'handoff') S.skipUndo = null;
  S.screen = screen;
  S.menu = false;
  S.custom = {};
  if (screen !== 'start') Guard.arm();
  render();
  S.inputAt = performance.now() + 450; // a tap that lands on a freshly shown screen belongs to the previous one (double tap)
}

// The word is sized as large as possible while still fitting entirely in its half of the card
function fitWord(el) {
  const box = el.parentElement, cs = getComputedStyle(box);
  const W = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const H = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (W <= 0 || H <= 0) return;
  el.style.maxWidth = W + 'px';
  el.style.overflowWrap = 'normal';
  const fits = () => el.scrollWidth <= el.clientWidth + 1 && el.offsetWidth <= W + 1 && el.offsetHeight <= H + 1;
  let lo = 14, hi = Math.max(40, Math.min(640, Math.ceil(H) + 2));
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    el.style.fontSize = mid + 'px';
    if (fits()) lo = mid; else hi = mid;
  }
  el.style.fontSize = lo + 'px';
  if (!fits()) el.style.overflowWrap = 'anywhere';
}
// Shrink the handoff name until it fits on one line instead of cutting it with an ellipsis
function fitName() {
  const el = root.querySelector('.bigname');
  if (!el) return;
  el.style.fontSize = '';
  let fs = parseFloat(getComputedStyle(el).fontSize);
  if (el.scrollWidth > el.clientWidth + 1) fs = Math.max(20, Math.floor(fs * el.clientWidth / el.scrollWidth));
  el.style.fontSize = fs + 'px';
  while (el.scrollWidth > el.clientWidth + 1 && fs > 20) { fs -= 1; el.style.fontSize = fs + 'px'; }
}
function fitWords() {
  const els = [...root.querySelectorAll('.lang .word')];
  els.forEach(fitWord);
  // on a bilingual card both words get the same size — the smaller one
  if (els.length > 1) {
    const min = Math.min(...els.map(el => parseFloat(el.style.fontSize) || 40));
    els.forEach(el => { el.style.fontSize = min + 'px'; });
  }
}
function applyScale() {
  const w = window.innerWidth, h = window.innerHeight;
  const k = w <= 520 ? 1 : Math.min(1.8, Math.max(1, Math.min(w / 430, h / 760)));
  document.documentElement.style.fontSize = (16 * k).toFixed(2) + 'px';
}
applyScale();
let resizeT = 0, lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    // the on-screen keyboard changes only the height: keep the scale while a name is being typed
    const typing = document.activeElement && document.activeElement.classList.contains('inp');
    if (!(typing && window.innerWidth === lastW)) applyScale();
    lastW = window.innerWidth;
    fitWords(); fitName();
  }, 80);
});
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitWords(); fitName(); });

// ---------- turn timer ----------
const hurryMs = g => Math.min(5000, mainMs(g) / 3);
function phaseKey(g, ph) { return ph.phase === 'main' && ph.left <= hurryMs(g) ? 'main-h' : ph.phase; }
let timer = 0, tickSec = -1;
// 10 updates per second: accurate enough, and easier on the battery than 60 fps
function schedule() { if (!timer && S.screen === 'turn') timer = setTimeout(loop, 100); }
function loop() {
  timer = 0;
  const g = S.game;
  if (S.screen !== 'turn' || !g || !g.turn || g.turn.paused || g.turn.done) return;
  const now = Date.now(), ph = phaseOf(g, now), key = phaseKey(g, ph);
  if (key !== S.phaseKey) {
    if (key === 'extra') { Snd.signal(); S.flash = true; }
    else if (key === 'over') { Snd.double(); S.flash = true; }
    saveGame();
    render();
    if (key === 'over') S.inputAt = performance.now() + 450; // "yes / no" appear under the finger that was on "Got it"
    return;
  }
  const c = document.getElementById('clock');
  if (c) { const s = fmt(ph.left); if (c.textContent !== s) c.textContent = s; }
  const p = Math.min(100, elapsed(g.turn, now) / 10 / (g.explainSec + g.extraSec)).toFixed(1) + '%';
  const cur = document.getElementById('cur'), past = document.getElementById('past');
  if (cur) cur.style.left = p;
  if (past) past.style.width = p;
  if (ph.phase === 'main') {
    const s = Math.ceil(ph.left / 1000);
    if (s >= 1 && s <= 5 && s !== tickSec) { tickSec = s; Snd.tick(); }
  }
  timer = setTimeout(loop, 100);
}

// ---------- phone "back" button ----------
const Guard = {
  armed: false,
  arm() { if (this.armed) return; try { history.pushState({ hat: 1 }, ''); this.armed = true; } catch (e) { } },
};
window.addEventListener('popstate', () => {
  Guard.armed = false;
  if (S.menu) { S.menu = false; render(); Guard.arm(); return; } // "back" closes the menu sheet
  const g = S.game;
  if (S.screen === 'turn' && g && g.turn && !g.turn.done && !g.turn.paused) { if (pause(g, Date.now())) S.autoPause = 'back'; saveGame(); render(); }
  else if (GAME_SCREENS.has(S.screen)) { S.menu = true; render(); }
  else if (S.screen === 'players' || S.screen === 'rules' || S.screen === 'results') { go('start'); return; }
  else if (S.screen === 'dicts') { go('players'); }
  else if (S.screen === 'settings') { go('dicts'); }
  else { history.back(); return; } // home screen: drop our extra entry so "back" really leaves at once
  Guard.arm();
});

// ---------- deleting saves on the start screen ----------
let undoTimer = 0;
function deleteSave(kind, id) {
  const list = kind === 'game' ? listGames() : listSetups();
  const i = list.findIndex(x => String(x.id) === String(id));
  if (i < 0) return render();
  S.undo = { kind, item: list[i], index: i };
  const rest = list.slice(0, i).concat(list.slice(i + 1));
  if (kind === 'game') { putGames(rest); if (S.game && String(S.game.id) === String(id)) S.game = null; } else putSetups(rest);
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { S.undo = null; if (S.screen === 'start') render(); }, 6000);
  render();
  S.inputAt = performance.now() + 450; // the next save slides under the cursor
}
function undoDelete() {
  const u = S.undo;
  if (!u) return;
  clearTimeout(undoTimer);
  const list = u.kind === 'game' ? listGames() : listSetups();
  list.splice(Math.min(u.index, list.length), 0, u.item);
  if (u.kind === 'game') putGames(list); else putSetups(list);
  S.undo = null;
  render();
}
// The first time a deletable button is shown on a touch screen it nudges left once
function hintSwipe() {
  if (S.screen !== 'start' || S.demo || Store.get('hintSwipe', false)) return;
  if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) return;
  const w = root.querySelector('.swipe');
  if (!w) return;
  Store.set('hintSwipe', true);
  w.classList.add('peek');
  setTimeout(() => w.classList.remove('peek'), 2400);
}
// Horizontal drag of a deletable button; vertical moves are left to scrolling
const Swipe = { el: null, wrap: null, id: 0, x0: 0, y0: 0, t0: 0, dx: 0, mode: '', mute: 0 };
root.addEventListener('pointerdown', e => {
  const el = e.target.closest('.swipe>.btn');
  if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
  Object.assign(Swipe, { el, wrap: el.parentElement, id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, dx: 0, mode: '' });
}, { passive: true });
root.addEventListener('pointermove', e => {
  if (!Swipe.el || e.pointerId !== Swipe.id) return;
  const dx = e.clientX - Swipe.x0, dy = e.clientY - Swipe.y0;
  if (!Swipe.mode) {
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      Swipe.mode = 'h';
      try { Swipe.el.setPointerCapture(e.pointerId); } catch (err) { }
      Swipe.el.classList.remove('pressed');
      Swipe.wrap.classList.add('dragging');
    } else if (Math.abs(dy) > 10) { Swipe.el = null; return; } else return;
  }
  Swipe.dx = dx < 0 ? dx : dx * 0.2; // only leftwards; a little resistance to the right
  Swipe.el.style.transform = `translateX(${Swipe.dx}px)`;
});
function endSwipe(e, cancel) {
  if (!Swipe.el || e.pointerId !== Swipe.id) return;
  const { el, wrap, dx, mode, t0 } = Swipe;
  Swipe.el = null;
  if (mode !== 'h') return;
  Swipe.mute = Date.now() + 400; // the click that follows a drag is not a tap
  const w = el.offsetWidth, speed = dx / Math.max(1, e.timeStamp - t0);
  const remove = !cancel && (-dx > w * 0.35 || (-dx > 40 && speed < -0.8));
  el.style.transition = 'transform .18s ease-out';
  if (remove) {
    el.style.transform = `translateX(${-w - 24}px)`;
    setTimeout(() => deleteSave(wrap.dataset.kind, wrap.dataset.id), 180);
  } else {
    el.style.transform = '';
    setTimeout(() => { el.style.transition = ''; wrap.classList.remove('dragging'); }, 200);
  }
}
root.addEventListener('pointerup', e => endSwipe(e, false));
root.addEventListener('pointercancel', e => endSwipe(e, true));

// ---------- actions ----------
function startGame() {
  const st = S.setup;
  const names = normalizedNames(st.names);
  if (dupIndexes(names).size) { go('players'); return; }
  const pool = buildPool(DICTS, st.sel);
  if (!pool.length) { go('dicts'); return; }
  const recent = Store.get('recent', []);
  const words = pickWords(pool, Math.min(st.words, pool.length), Array.isArray(recent) ? recent : [], RNG);
  if (!S.demo) Store.set('recent', rememberWords(Array.isArray(recent) ? recent : [], words));
  S.game = newGame({ names, words, explainSec: st.explain, extraSec: st.extra, wordLang: st.wordLang, seed: newSeed() });
  S.game.id = S.game.seed;
  S.game.setup = { names: st.names.slice(), sel: st.sel.slice(), wordLang: st.wordLang, words: st.words, explain: st.explain, extra: st.extra };
  rememberSetup(st);
  saveGame();
  go('handoff');
}
function resumeGame() {
  const g = S.game;
  if (!g) return go('start');
  if (g.over) return go('results');
  if (g.turn) return go(g.turn.done ? 'summary' : 'turn');
  go('handoff');
}
function finishGame() {
  learnPace(S.game);
  saveGame(); // removes the finished game from the saves
  go('results');
}

function setValue(key, v) {
  const [lo, hi] = RANGE[key];
  S.setup[key] = Math.min(hi, Math.max(lo, v));
}

const ACTIONS = {
  'ui-lang': d => { S.ui.lang = d.v; Store.set('ui', S.ui); render(); },
  sound: () => { S.ui.sound = !S.ui.sound; Store.set('ui', S.ui); render(); if (S.ui.sound) { Snd.unlock(); Snd.tick(); } },
  go: d => go(d.v),
  new: () => { S.setup = freshSetup(); go('players'); },
  // "Play again": the same setup, prefilled, to adjust and start. From the results screen it is the setup
  // of the game that just ended (older saves without it: a setup with the same players, else rebuilt from the game)
  repeat: d => {
    const g = S.game;
    let src = d.id ? listSetups().find(s => String(s.id) === String(d.id)) : null;
    if (!d.id && g) {
      const names = g.players.map(p => p.name).join('\n');
      src = g.setup || listSetups().find(s => normalizedNames(s.names).join('\n') === names)
        || { names: g.players.map(p => p.name), wordLang: g.wordLang, words: g.words.length, explain: g.explainSec, extra: g.extraSec };
    }
    S.setup = normalizeSetup(src || listSetups()[0]);
    go('players');
  },
  continue: d => {
    const g = listGames().find(x => String(x.id) === String(d.id));
    if (!g) return render();
    // only a turn that was still running when saved was paused by leaving the page
    const running = g.turn && !g.turn.done && !g.turn.paused;
    S.game = restore(g, g.savedAt || Date.now());
    S.autoPause = running && S.game.turn.paused ? 'hidden' : '';
    resumeGame();
  },
  'del-save': d => deleteSave(d.kind, d.id),
  undo: () => undoDelete(),
  tag: d => { S.setup.names = toggleName(S.setup.names, d.n); render(); },
  forget: d => { if (S.demo) S.demo.names = forgetName(S.demo.names, d.n); else Store.set('names', forgetName(nameMemory(), d.n)); render(); },
  'add-player': () => {
    if (S.setup.names.length >= LIMITS.maxPlayers) return;
    S.setup.names.push('');
    render();
    const inputs = root.querySelectorAll('.inp');
    inputs[inputs.length - 1].focus();
  },
  'del-player': d => { if (S.setup.names.length > LIMITS.minPlayers) { S.setup.names.splice(+d.i, 1); render(); } },
  'to-dicts': () => {
    if (dupIndexes(S.setup.names).size) return render();
    S.setup.names = S.setup.names.map(n => n.trim().slice(0, LIMITS.maxName));
    if (!S.demo) Store.set('names', rememberNames(nameMemory(), S.setup.names));
    go('dicts');
  },
  cell: d => { const s = new Set(S.setup.sel); s.has(d.id) ? s.delete(d.id) : s.add(d.id); S.setup.sel = [...s]; render(); },
  row: d => toggleMany(AGES.map(a => d.theme + '.' + a)),
  col: d => toggleMany(THEMES.themes.map(th => th.id + '.' + d.age)),
  group: d => toggleMany(THEMES.themes.filter(th => th.group === d.group).flatMap(th => AGES.map(a => th.id + '.' + a))),
  clear: () => { S.setup.sel = []; render(); },
  wlang: d => { S.setup.wordLang = d.v; render(); },
  set: d => { setValue(d.k, +d.v); S.custom[d.k] = false; render(); },
  custom: d => { S.custom[d.k] = !S.custom[d.k]; render(); },
  step: d => { const k = d.k; setValue(k, S.setup[k] + (+d.d) * RANGE[k][2]); render(); },
  'start-game': () => startGame(),
  'start-turn': () => {
    const g = S.game;
    if (!g || g.turn || g.over) return resumeGame();
    if (!startTurn(g, Date.now(), RNG)) return resumeGame();
    tickSec = -1;
    Snd.start();
    saveGame();
    go('turn');
  },
  'skip-turn': () => {
    const g = S.game, name = g.players[pairFor(g, g.t).e].name;
    if (!skipTurn(g)) return;
    saveGame();
    go('handoff'); // arms the double-tap guard: the next name appears under the finger
    S.skipUndo = { name, t: g.t, history: g.history.length };
    render();
  },
  unskip: () => {
    const g = S.game, u = S.skipUndo;
    S.skipUndo = null;
    if (u && g.t === u.t && g.history.length === u.history && unskipTurn(g)) saveGame();
    go('handoff');
  },
  menu: () => { S.menu = true; render(); },
  'menu-close': () => { S.menu = false; render(); },
  noop: () => { },
  'end-game': () => { S.menu = 'end'; render(); },
  'end-yes': () => { S.menu = false; endGame(S.game, Date.now()); finishGame(); },
  guess: () => {
    const g = S.game;
    const res = guess(g, Date.now(), RNG);
    if (res === 'ignored') return;
    Snd.guessed();
    vib(20);
    saveGame();
    if (res === 'ended') return go('summary');
    render();
    const card = document.getElementById('card');
    if (card) { const p = document.createElement('div'); p.className = 'plus'; p.textContent = '+1'; card.appendChild(p); setTimeout(() => p.remove(), 800); }
  },
  answer: d => { if (answer(S.game, d.v === '1', Date.now())) { saveGame(); go('summary'); } },
  pause: () => { if (pause(S.game, Date.now())) { S.autoPause = ''; saveGame(); render(); } },
  resume: () => { if (resume(S.game, Date.now())) { S.autoPause = ''; tickSec = -1; saveGame(); render(); } },
  'end-turn': () => { if (endTurnEarly(S.game, Date.now())) { saveGame(); go('summary'); } },
  toggle: d => { if (toggleResult(S.game, +d.i)) { saveGame(); render(); } },
  confirm: () => {
    const g = S.game;
    if (!confirmTurn(g)) return resumeGame();
    if (g.over) return finishGame();
    saveGame();
    go('handoff');
  },
};
function toggleMany(ids) {
  const avail = ids.filter(id => DICTS[id]);
  const s = new Set(S.setup.sel);
  const allOn = avail.every(id => s.has(id));
  avail.forEach(id => (allOn ? s.delete(id) : s.add(id)));
  S.setup.sel = [...s];
  render();
}

// ---------- events ----------
const PRESSABLE = '.btn,.ic,.chip,.seg button,.bx,.th,.agecol,.row,.x,.link,.ntag .tx,.ntag .xx,.del,.toast button';
let pressed = null;
root.addEventListener('pointerdown', e => {
  const el = e.target.closest(PRESSABLE);
  if (!el || el.disabled || performance.now() < S.inputAt) return;
  el.classList.add('pressed');
  pressed = el;
}, { passive: true });
const unpress = () => { if (pressed) { const el = pressed; pressed = null; setTimeout(() => el.classList.remove('pressed'), 110); } };
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => root.addEventListener(ev, unpress, { passive: true }));
document.addEventListener('touchstart', () => { }, { passive: true }); // enables :active in iOS Safari

root.addEventListener('click', e => {
  if (Date.now() < Swipe.mute) return;
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (e.isTrusted && performance.now() < S.inputAt && el.dataset.act !== 'sound') return;
  Snd.unlock();
  const fn = ACTIONS[el.dataset.act];
  if (fn) fn(el.dataset, el, e);
});
root.addEventListener('input', e => {
  const el = e.target;
  if (!el.classList.contains('inp')) return;
  S.setup.names[+el.dataset.i] = el.value;
  const dups = dupIndexes(S.setup.names);
  root.querySelectorAll('.inp').forEach(inp => inp.classList.toggle('bad', dups.has(+inp.dataset.i)));
  const err = document.getElementById('dup'), next = document.getElementById('next'), count = document.getElementById('pcount');
  if (err) err.hidden = !dups.size;
  if (next) next.disabled = !!dups.size;
  if (count) count.textContent = t('playersFoot', { n: pl(normalizedNames(S.setup.names).length, 'playersForms') });
  root.querySelectorAll('.ntag').forEach(tag => tag.classList.toggle('on', hasName(S.setup.names, tag.dataset.n)));
});
root.addEventListener('keydown', e => {
  const el = e.target;
  if (e.key !== 'Enter' || !el.classList.contains('inp')) return;
  e.preventDefault();
  const inputs = [...root.querySelectorAll('.inp')];
  const i = inputs.indexOf(el);
  if (i < inputs.length - 1) inputs[i + 1].focus(); else el.blur();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    const g = S.game;
    if (S.screen === 'turn' && g && g.turn && pause(g, Date.now())) { S.autoPause = 'hidden'; render(); }
    saveGame();
  } else {
    Wake.sync(Wake.want);
    Confetti.sync(S.screen === 'results');
    if (S.screen === 'turn') schedule();
  }
});
window.addEventListener('pagehide', saveGame);

// ---------- startup ----------
(function boot() {
  const nojs = document.getElementById('nojs');
  if (nojs) nojs.remove();
  const demo = /[#&]demo=(\w+)/.exec(location.hash);
  if (demo) return Demo(demo[1]);
  migrateSaves();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
  if (Store.get('names', null) === null) Store.set('names', rememberNames([], listSetups().flatMap(s => s.names).filter(n => typeof n === 'string' && !/^(Игрок|Player) \d+$/.test(n.trim()))));
  S.setup = normalizeSetup(listSetups()[0]);
  render();
})();

// Demo mode for screenshots and layout checks: #demo=<screen>[&lang=ru|en][&wl=ru|en|both]. Nothing is stored.
function Demo(which) {
  S.ui.sound = false;
  const lang = /[#&]lang=(\w+)/.exec(location.hash);
  if (lang) S.ui.lang = lang[1];
  const wl = /[#&]wl=(\w+)/.exec(location.hash);
  const pool = buildPool(DICTS, Object.keys(DICTS));
  const pick = ['вулкан', 'лабиринт', 'изобретатель', 'секрет', 'компромисс', 'парадокс'];
  const words = pick.map(ru => pool.find(w => w.ru === ru) || { ru, en: ru, k: wordKey(ru) }).concat(pickWords(pool, 34, [], makeRng(7)));
  const ru = S.ui.lang !== 'en';
  const names = ru ? ['Маша', 'Петя', 'Оля', 'Папа'] : ['Anna', 'Ben', 'Chloe', 'Dad'];
  const g = newGame({ names, words, explainSec: 60, extraSec: 10, wordLang: wl ? wl[1] : 'both', seed: 4 });
  g.id = 4;
  const now = Date.now();
  const setupA = normalizeSetup({ names: names.slice(), sel: defaultSel(), words: 40 });
  const setupB = normalizeSetup({ names: ru ? ['Аня', 'Боря', 'Вика'] : ['Amy', 'Bob', 'Vic'], sel: Object.keys(DICTS).slice(0, 4), words: 20 });
  const setupC = normalizeSetup({ names: ru ? ['Бабушка', 'Лиза', 'Тимур'] : ['Grandma', 'Lisa', 'Tim'], sel: Object.keys(DICTS).slice(0, 6), words: 30 });
  S.demo = {
    names: names.concat(ru ? ['Бабушка', 'Дядя Ваня', 'Лиза', 'Тимур'] : ['Grandma', 'Uncle Bob', 'Lisa', 'Tim']),
    games: [], setups: [setupA, setupB, setupC].map(s => Object.assign(s, { id: setupSig(s) })),
  };
  S.game = g;
  S.setup = Object.assign({}, setupA);
  if (which === 'tags') { S.setup.names = ['', '']; which = 'players'; }
  const rng = makeRng(3);
  const turnAt = (elapsedMs, wordRu) => {
    startTurn(g, now - elapsedMs, rng);
    if (wordRu) { const i = g.words.findIndex(w => w.ru === wordRu); g.hat.push(g.turn.word); g.hat.splice(g.hat.indexOf(i), 1); g.turn.word = i; }
  };
  switch (which) {
    case 'start': S.demo.games = [Object.assign({}, g, { savedAt: now })]; S.screen = 'start'; break;
    case 'players': case 'dicts': case 'settings': case 'rules': S.screen = which; break;
    case 'handoff': S.screen = 'handoff'; break;
    case 'main': turnAt(21000, 'вулкан'); S.screen = 'turn'; break;
    case 'hurry': turnAt(56000, 'лабиринт'); S.screen = 'turn'; break;
    case 'extra': turnAt(62000, 'изобретатель'); S.screen = 'turn'; break;
    case 'over': turnAt(75000, 'изобретатель'); S.screen = 'turn'; break;
    case 'long': turnAt(5000, 'компромисс'); S.screen = 'turn'; break;
    case 'pause': turnAt(46000, 'вулкан'); pause(g, now); S.autoPause = 'hidden'; S.screen = 'turn'; break;
    case 'summary':
      for (let i = 0; i < 4; i++) { startTurn(g, now, rng); g.turn.shownAt = 0; guess(g, now, rng); endTurnEarly(g, now); confirmTurn(g); }
      turnAt(1000, 'секрет'); g.turn.shownAt = 0; guess(g, now, rng); g.turn.shownAt = 0; guess(g, now, rng); g.turn.shownAt = 0; endTurnEarly(g, now); S.screen = 'summary'; break;
    case 'results':
      for (let i = 0; i < 9 && !g.over; i++) { startTurn(g, now, rng); for (let k = 0; k < 4; k++) { g.turn.shownAt = 0; if (guess(g, now, rng) !== 'next') break; } if (!g.turn.done) endTurnEarly(g, now); confirmTurn(g); }
      endGame(g, now); S.screen = 'results'; break;
    default: S.screen = 'start';
  }
  render();
}
