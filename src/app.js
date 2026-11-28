// UI of the PICKIT game (the Hat word game). Already loaded above: core (core.js), texts (i18n.js), dictionaries (THEMES, DICTS).
const APP_URL = 'https://k06a.github.io/pickit/';
const AGES = THEMES.ages;
const E = {
  SPEAK: '\u{1F5E3}️', ZIP: '\u{1F910}', HAND: '\u{1F64B}', BELL: '\u{1F514}', ALARM: '⏰',
  PAUSE: '⏸️', HOURGLASS: '⏳', PHONE: '\u{1F4F1}', NO: '\u{1F6AB}', SHH: '\u{1F92B}',
  DONE: '✅', TROPHY: '\u{1F3C6}', GLOBE: '\u{1F30D}', TIMER: '⏱️', BOOKS: '\u{1F4DA}',
  HAT: '\u{1F3A9}', GO: '\u{1F7E2}', PEOPLE: '\u{1F465}', HANDS: '\u{1F91D}', TRASH: '\u{1F5D1}\uFE0F',
};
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

const S = {
  screen: 'start',
  ui: Object.assign({ lang: (navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en', sound: true }, Store.get('ui', {})),
  setup: null,
  game: null,
  menu: false,
  custom: {},
  err: '',
  flash: false,
  popWord: null,
};

function defaultSel() {
  const have = Object.keys(DICTS);
  const mid = have.filter(id => id.endsWith('.12'));
  return mid.length ? mid : have;
}
function loadSetup() {
  const s = Object.assign({}, DEFAULT_SETUP, Store.get('setup', {}));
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
  const memory = nameMemory();
  return Object.assign({}, DEFAULT_SETUP, { names: memory.length ? ['', ''] : DEFAULT_SETUP.names.slice(), sel: defaultSel() });
}
function nameMemory() {
  if (S.demoNames) return S.demoNames; // demo mode never touches the saved memory
  const m = Store.get('names', null);
  return Array.isArray(m) ? m.filter(n => typeof n === 'string' && n.trim()) : [];
}
function lastSetup() {
  const s = Store.get('setup', null);
  if (!s || !Array.isArray(s.names) || s.names.length < 2 || !Array.isArray(s.sel) || !s.sel.some(id => DICTS[id])) return null;
  return loadSetup();
}

// ---------- texts ----------
function t(key, vars) {
  const L = TEXT[S.ui.lang] || TEXT.ru;
  let s = L[key] !== undefined ? L[key] : (TEXT.ru[key] !== undefined ? TEXT.ru[key] : key);
  if (vars) s = String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));
  return s;
}
const pl = (n, formsKey) => n + ' ' + plural(S.ui.lang, n, (TEXT[S.ui.lang] || TEXT.ru)[formsKey]);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const up = s => String(s).toLocaleUpperCase(S.ui.lang === 'ru' ? 'ru' : 'en');
const themeName = th => (S.ui.lang === 'en' ? THEME_EN[th.id] : th.short) || th.title;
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
  start() { this.tone(523, 0.14, 0.25); this.tone(784, 0.22, 0.25, 0.12); },
  tick() { this.tone(1400, 0.05, 0.12, 0, 'square'); },
  guessed() { this.tone(988, 0.1, 0.25); this.tone(1319, 0.18, 0.25, 0.08); },
  signal() { this.tone(880, 0.6, 0.5, 0, 'triangle'); this.tone(1760, 0.4, 0.12); vib(300); },
  double() { this.tone(660, 0.4, 0.5, 0, 'triangle'); this.tone(660, 0.5, 0.5, 0.5, 'triangle'); vib([250, 150, 250]); },
};
const Wake = {
  lock: null, want: false,
  async sync(want) {
    this.want = want;
    try {
      if (want && !this.lock && !document.hidden && navigator.wakeLock) {
        const l = await navigator.wakeLock.request('screen');
        this.lock = l;
        l.addEventListener('release', () => { if (this.lock === l) this.lock = null; });
      } else if (!want && this.lock) {
        const l = this.lock; this.lock = null; await l.release();
      }
    } catch (e) { }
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

// ---------- game save ----------
function saveGame() { if (S.game) Store.set('game', Object.assign({}, S.game, { savedAt: Date.now() })); }
function loadGame() {
  const g = Store.get('game', null);
  if (!g || g.v !== 1 || !Array.isArray(g.players) || !Array.isArray(g.words) || !Array.isArray(g.hat)) return null;
  return restore(g, g.savedAt || Date.now());
}

// ---------- markup snippets ----------
const HAT = cls => `<svg class="${cls || ''}" aria-hidden="true"><use href="#hat"/></svg>`;
const soundBtn = () => `<button class="ic" data-act="sound" aria-label="${t('sound')}"><svg><use href="#${S.ui.sound ? 'snd' : 'sndoff'}"/></svg></button>`;
const iconBtn = (act, inner, label) => `<button class="ic" data-act="${act}" aria-label="${esc(label || act)}">${inner}</button>`;
const PAUSE_ICON = '<i></i><i></i>';
const SP = '<span class="sp"></span>';
function top(left, title, sub) {
  return `<div class="top">${left}<div class="tt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${soundBtn()}</div>`;
}
function band(color, emoji, title, clock, barPct, extra) {
  const bar = barPct == null ? '' : `<div class="bar"><i id="bar" style="width:${barPct}%"></i></div>`;
  const clk = clock == null ? '' : `<div class="clock" id="clock">${clock}</div>`;
  return `<div class="band ${color} ${extra || ''}"><div class="band-row"><div class="band-t">${emo(emoji)}<span>${title}</span></div>${clk}</div>${bar}</div>`;
}
const role = (kind, emoji, name, status) =>
  `<div class="role ${kind}">${emo(emoji)}<div><div class="nm">${esc(name)}</div><div class="st">${status}</div></div></div>`;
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

// ---------- screens ----------
const SCREENS = {
  start() {
    const g = S.game && !S.game.over ? S.game : null;
    const last = lastSetup();
    const L = S.ui.lang;
    let main = '';
    // Saves can be deleted: swipe left on touch screens, ✕ with a mouse; an undo toast follows
    const deletable = (kind, btn) => `<div class="swipe" data-kind="${kind}"><div class="swipe-bg" aria-hidden="true">${emo(E.TRASH)}${t('delete')}</div>${btn}<button class="del" data-act="del-save" data-kind="${kind}" aria-label="${esc(t('deleteLabel'))}">✕</button></div>`;
    if (g) main += deletable('game', `<button class="btn ink" data-act="continue">${t('continue')}<small>${t('continueSub', { n: g.turn ? g.turn.no : turnNo(g), h: hatAfterTurn(g) })}</small></button>`);
    if (last) {
      const names = normalizedNames(last.names).join(', ');
      const sub = `${names} · ${pl(last.sel.length, 'dictForms')} · ${pl(last.words, 'wordForms')}`;
      main += deletable('setup', `<button class="btn ${g ? 'ghost' : 'ink'}" data-act="repeat">${t('repeat')}<small>${esc(sub)}</small></button>`);
    }
    main += `<button class="btn ${g || last ? 'ghost' : 'ink'}" data-act="new">${t('newGame')}</button>`;
    if (S.undo) main += `<div class="toast" role="status"><span>${t(S.undo.kind === 'game' ? 'deletedGame' : 'deletedSetup')}</span><button data-act="undo">${t('undo')}</button></div>`;
    return `<div class="scr">
      <div class="top wide"><span class="seg"><button data-act="ui-lang" data-v="ru" class="${L === 'ru' ? 'on' : ''}">RU</button><button data-act="ui-lang" data-v="en" class="${L === 'en' ? 'on' : ''}">EN</button></span><span></span>${soundBtn()}</div>
      <div class="grow col">${HAT('hat-xl')}<h1 class="logo">${t('appName')}</h1><p class="tag">${t('tagline')}</p></div>
      <div class="foot">${main}<button class="link" data-act="go" data-v="rules">${t('howTo')}</button></div>
    </div>`;
  },

  players() {
    const names = S.setup.names, memory = nameMemory();
    const dups = dupIndexes(names);
    const rows = names.map((n, i) => `<div class="prow"><i>${i + 1}</i><input class="inp ${dups.has(i) ? 'bad' : ''}" data-i="${i}" value="${esc(n)}" placeholder="${esc(t('playerN', { n: i + 1 }))}" maxlength="${LIMITS.maxName}" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="${i < names.length - 1 ? 'next' : 'done'}"><button class="x" data-act="del-player" data-i="${i}" aria-label="✕" ${names.length <= LIMITS.minPlayers ? 'disabled' : ''}>✕</button></div>`).join('');
    return `<div class="scr">
      ${top(iconBtn('go', '←', t('back')).replace('data-act="go"', 'data-act="go" data-v="start"'), t('playersTitle'), t('step', { a: 1 }))}
      <div class="body">
        <div class="note">${emo(E.PEOPLE)} ${t(memory.length ? 'playersNoteTags' : 'playersNote')}</div>
        ${rows}
        <div class="pair"><button class="btn sm ghost" data-act="add-player" ${names.length >= LIMITS.maxPlayers ? 'disabled' : ''}>${t('add')}</button><button class="btn sm ghost" data-act="shuffle">${t('shuffle')}</button></div>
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
    const rows = THEMES.themes.filter(th => AGES.some(a => DICTS[th.id + '.' + a])).map(th => {
      const cells = AGES.map(a => {
        const id = th.id + '.' + a;
        if (!DICTS[id]) return '<span class="bx na"></span>';
        return `<button class="bx ${sel.has(id) ? 'on' : ''}" data-act="cell" data-id="${id}" aria-label="${esc(themeName(th))} ${a}+"></button>`;
      }).join('');
      return `<div class="gr ${th.id === 'systems' || th.id === 'mind' ? 'star' : ''}"><button class="th" data-act="row" data-theme="${th.id}">${emo(th.emoji)}${esc(themeName(th))}</button>${cells}</div>`;
    }).join('');
    const words = S.setup.sel.reduce((n, id) => n + (COUNTS[id] || 0), 0);
    return `<div class="scr">
      ${top(iconBtn('go', '←', t('back')).replace('data-act="go"', 'data-act="go" data-v="players"'), t('dictsTitle'), t('step', { a: 2 }))}
      <div class="body">
        <div class="dgrid">${head}${rows}</div>
        <p class="hint">${t('dictsHint')}</p>
      </div>
      <div class="foot">
        <div class="sum"><span>${t('selected', { k: S.setup.sel.length, n: words })}</span><button class="link" data-act="clear">${t('clear')}</button></div>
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
      ${top(iconBtn('go', '←', t('back')).replace('data-act="go"', 'data-act="go" data-v="dicts"'), t('settingsTitle'), t('step', { a: 3 }))}
      <div class="body">
        <div class="dsum">${emo(E.BOOKS)}<div><b>${pl(st.sel.length, 'dictForms')}</b><br>${t('wordsCard', { n: pl(size, 'wordForms') })}</div><button class="link" data-act="go" data-v="dicts">${t('change')}</button></div>
        <div class="lbl">${emo(E.GLOBE)}${t('wordLang')}</div>
        <div class="chips c3"><button class="chip ${wl === 'ru' ? 'on' : ''}" data-act="wlang" data-v="ru">${t('langRu')}</button><button class="chip ${wl === 'en' ? 'on' : ''}" data-act="wlang" data-v="en">${t('langEn')}</button><button class="chip ${wl === 'both' ? 'on' : ''}" data-act="wlang" data-v="both">${t('langBoth')}</button></div>
        <div class="lbl">${emo(E.HAT)}${t('wordsInHat')}</div>
        ${chips('words')}
        ${st.words > size ? `<p class="hint">${t('onlyWords', { n: pl(size, 'wordForms') })}</p>` : ''}
        <div class="lbl">${emo(E.TIMER)}${t('explainTime')}</div>
        ${chips('explain')}
        <div class="lbl">${emo(E.BELL)}${t('extraTime')}</div>
        ${chips('extra')}
        <p class="hint">${t('extraHint')}</p>
      </div>
      <div class="foot"><button class="btn ink" data-act="start-game" ${size ? '' : 'disabled'}>${t('startGame')}</button></div>
    </div>`;
  },

  handoff() {
    const g = S.game, P = g.players, { e, g: gu } = pairFor(g, g.t);
    return `<div class="scr dark handoff">
      ${top(iconBtn('menu', '≡', t('menu')), t('turn', { n: turnNo(g) }), t('inHat', { n: g.hat.length }))}
      ${band('grey', E.PAUSE, t('timeStopped'), fmt(mainMs(g)), 100)}
      <div class="spot"><div class="circle">${HAT()}</div></div>
      <p class="over">${emo(E.PHONE)}${t('phoneTo')}</p>
      <h2 class="bigname">${esc(P[e].name)}</h2>
      ${roles(role('wait', E.SPEAK, P[e].name, t('explains')), role('wait', E.HAND, P[gu].name, t('answers')))}
      <div class="rules"><p>${emo(E.SPEAK)}<span>${t('rule1')}</span></p><p>${emo(E.NO)}<span>${t('rule2')}</span></p><p>${emo(E.SHH)}<span>${t('rule3')}</span></p></div>
      <button class="btn gold" data-act="start-turn">${esc(t('imStart', { name: up(P[e].name) }))}</button>
      <button class="link mut" data-act="skip-turn">${t('skipTurn')}</button>
    </div>`;
  },

  turn() {
    const g = S.game, tr = g.turn, P = g.players, ex = P[tr.e].name, gu = P[tr.g].name;
    if (tr.paused) {
      const ph = phaseOf(g, Date.now());
      return `<div class="scr turn">
        ${top(SP, t('turn', { n: tr.no }))}
        ${band('grey', E.PAUSE, t('paused'), fmt(ph.left), Math.round(100 * ph.left / ph.total))}
        ${roles(role('wait', E.PAUSE, ex, t('paused').toLocaleLowerCase()), role('wait', E.PAUSE, gu, t('paused').toLocaleLowerCase()))}
        <div class="wordcard closed">${HAT()}<p>${t('wordHidden')}</p></div>
        <div class="acts"><button class="btn ink" data-act="resume">${t('resumeTurn')}</button>
        <div class="pair"><button class="btn sm ghost" data-act="end-turn">${t('endTurn')}</button><button class="btn sm ghost" data-act="end-game">${t('endGame')}</button></div>
        <button class="link" data-act="go" data-v="start">${t('toMenu')}</button></div>
      </div>`;
    }
    const now = Date.now(), ph = phaseOf(g, now), key = phaseKey(g, ph);
    S.phaseKey = key;
    const w = g.words[tr.word];
    const pop = S.popWord !== tr.word;
    S.popWord = tr.word;
    const flash = S.flash ? 'flash' : '';
    S.flash = false;
    const guessed = tr.log.filter(r => r.ok).length;
    const pct = Math.round(100 * ph.left / ph.total);
    if (ph.phase === 'main') {
      const hurry = key === 'main-h';
      return `<div class="scr turn">
        ${top(iconBtn('pause', PAUSE_ICON, t('paused')), t('turn', { n: tr.no }))}
        ${band('green', hurry ? E.HOURGLASS : E.SPEAK, hurry ? t('soon') : t('explainNow'), fmt(ph.left), pct, (hurry ? 'hurry ' : '') + flash)}
        ${roles(role('ok', E.SPEAK, ex, t('talks')), role('ok', E.HAND, gu, t('answers')))}
        ${cardHtml(w, g.wordLang, pop)}
        <div class="meta"><span>${t('guessedN', { n: guessed })}</span>${hatMeta(g.hat.length)}</div>
        <div class="actions"><button class="btn ok" data-act="guess">${t('gotIt')}</button></div>
      </div>`;
    }
    if (ph.phase === 'extra') {
      return `<div class="scr turn t-orange">
        ${top(iconBtn('pause', PAUSE_ICON, t('paused')), t('turn', { n: tr.no }))}
        ${band('orange', E.BELL, t('stopAnswer'), fmt(ph.left), pct, flash)}
        ${roles(role('no', E.ZIP, ex, t('noTalk')), role('ok', E.HAND, gu, t('answers')))}
        ${cardHtml(w, g.wordLang, pop)}
        <div class="meta"><span>${t('noNew')}</span>${hatMeta(g.hat.length)}</div>
        <div class="actions"><button class="btn ok" data-act="guess">${t('gotIt')}</button></div>
      </div>`;
    }
    return `<div class="scr turn t-red">
      ${top(SP, t('turn', { n: tr.no }))}
      ${band('red', E.ALARM, t('timeUp'), fmt(0), 0, flash)}
      ${roles(role('no', E.ZIP, ex, t('noTalk')), role('no', E.ZIP, gu, t('noAnswer')))}
      ${cardHtml(w, g.wordLang, pop)}
      <p class="ask">${t('didGuess')}</p>
      <div class="actions yn"><button class="btn no" data-act="answer" data-v="0">${t('no')}<small>${t('noSub')}</small></button><button class="btn ok" data-act="answer" data-v="1">${t('yes')}<small>${t('yesSub')}</small></button></div>
    </div>`;
  },

  summary() {
    const g = S.game, tr = g.turn, P = g.players;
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
      const np = pairFor(g, g.t + 1);
      next = `<p class="next">${t('next')} ${emo(E.SPEAK)}<b>${esc(P[np.e].name)}</b> → ${emo(E.HAND)}<b>${esc(P[np.g].name)}</b></p>`;
      btn = `<button class="btn ink" data-act="confirm">${esc(t('passTo', { name: up(P[np.e].name) }))}</button>`;
    }
    return `<div class="scr">
      ${top(SP, t('summaryTitle', { n: tr.no }), t('inHat', { n: hatN }))}
      ${band('ink', E.DONE, t('turnOver'))}
      ${roles(`<div class="role pts">${emo(E.SPEAK)}<div><div class="nm">${esc(P[tr.e].name)}</div><div class="st">+${ok}</div></div></div>`,
              `<div class="role pts">${emo(E.HAND)}<div><div class="nm">${esc(P[tr.g].name)}</div><div class="st">+${ok}</div></div></div>`)}
      <div class="body">
        ${rows ? `<div class="list">${rows}</div><p class="fnote">${t('fixHint')}</p>` : `<p class="fnote">${t('noWords')}</p>`}
      </div>
      <div class="foot">${next}${btn}</div>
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
    const rows = r.map((p, i) => `<div class="tr"><i class="md" aria-label="${p.place}">${medal(p.place, i)}</i><b>${esc(p.name)}</b><span>${p.ex === maxEx && maxEx > 0 ? `<span class="mx">${p.ex}</span>` : p.ex}</span><span>${p.gu === maxGu && maxGu > 0 ? `<span class="mx">${p.gu}</span>` : p.gu}</span><strong>${p.total}</strong></div>`).join('');
    const sub = t('gameSub', { w: pl(guessed, 'wordForms'), t: pl(g.history.length, 'turnForms') });
    return `<div class="scr">
      ${top(iconBtn('go', '⌂', t('toMenu')).replace('data-act="go"', 'data-act="go" data-v="start"'), t('gameOver'), sub)}
      <div class="body">
        <div class="grow col win">${HAT()}${head}</div>
        <div class="table"><div class="tr h"><i></i><b class="tl">${t('player')}</b><span>${emo(E.SPEAK)}</span><span>${emo(E.HAND)}</span><span class="tl">${t('total')}</span></div>${rows}</div>
        <p class="tnote">${t('legend')}${g.hat.length ? ' · ' + t('leftInHat', { n: g.hat.length }) : ''}</p>
      </div>
      <div class="foot">
        <button class="btn ink" data-act="repeat">${t('repeat')}<small>${t('repeatSame')}</small></button>
        <button class="btn ghost" data-act="new">${t('newGame')}</button>
      </div>
    </div>`;
  },

  rules() {
    return `<div class="scr">
      ${top(iconBtn('go', '←', t('back')).replace('data-act="go"', 'data-act="go" data-v="start"'), t('rulesTitle'))}
      <div class="body">
        <div class="step w">${emo(E.PHONE)}<div><b>${t('r1t')}</b>${t('r1')}</div></div>
        <div class="step g">${emo(E.GO)}<div><b>${t('r2t')}</b>${t('r2')}</div></div>
        <div class="step o">${emo(E.BELL)}<div><b>${t('r3t')}</b>${t('r3')}</div></div>
        <div class="step r">${emo(E.ALARM)}<div><b>${t('r4t')}</b>${t('r4')}</div></div>
        <div class="rules light"><p>${emo(E.SPEAK)}<span>${t('can')}</span></p><p>${emo(E.NO)}<span>${t('cant')}</span></p><p>${emo(E.HAT)}<span>${t('stays')}</span></p></div>
        <div class="note">${t('points')}</div>
      </div>
      <div class="foot"><button class="btn ink" data-act="go" data-v="start">${t('gotItBtn')}</button></div>
    </div>`;
  },
};

function menuHtml() {
  return `<div class="overlay" data-act="menu-close"><div class="sheet" data-act="noop">
    <h3>${t('menu')}</h3>
    <button class="btn ink" data-act="menu-close">${t('back')}</button>
    <button class="btn ghost" data-act="end-game">${t('endGame')}</button>
    <button class="btn ghost" data-act="go" data-v="start">${t('toMenu')}</button>
  </div></div>`;
}

// ---------- rendering ----------
const root = document.getElementById('app');
const GAME_SCREENS = new Set(['handoff', 'turn', 'summary']);

function render() {
  const fn = SCREENS[S.screen] || SCREENS.start;
  const prevBody = root.querySelector('.body');
  const keepScroll = prevBody && root.dataset.screen === S.screen ? prevBody.scrollTop : 0;
  root.innerHTML = fn() + (S.menu ? menuHtml() : '');
  root.dataset.screen = S.screen;
  const body = root.querySelector('.body');
  if (body && keepScroll) body.scrollTop = keepScroll;
  fitWords();
  Confetti.sync(S.screen === 'results');
  hintSwipe();
  Wake.sync(GAME_SCREENS.has(S.screen));
  schedule();
}

function go(screen) {
  if (screen !== 'start') S.undo = null;
  S.screen = screen;
  S.menu = false;
  S.custom = {};
  if (GAME_SCREENS.has(screen)) Guard.arm();
  render();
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
let resizeT = 0;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { applyScale(); fitWords(); }, 80); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWords);

// ---------- turn timer ----------
const hurryMs = g => Math.min(10000, mainMs(g) / 3);
function phaseKey(g, ph) { return ph.phase === 'main' && ph.left <= hurryMs(g) ? 'main-h' : ph.phase; }
let timer = 0, tickSec = -1;
// 10 updates per second: accurate enough, and easier on the battery than 60 fps
function schedule() { if (!timer && S.screen === 'turn') timer = setTimeout(loop, 100); }
function loop() {
  timer = 0;
  const g = S.game;
  if (S.screen !== 'turn' || !g || !g.turn || g.turn.paused || g.turn.done) return;
  const ph = phaseOf(g, Date.now()), key = phaseKey(g, ph);
  if (key !== S.phaseKey) {
    if (key === 'extra') { Snd.signal(); S.flash = true; }
    else if (key === 'over') { Snd.double(); S.flash = true; }
    saveGame();
    render();
    return;
  }
  const c = document.getElementById('clock');
  if (c) { const s = fmt(ph.left); if (c.textContent !== s) c.textContent = s; }
  const b = document.getElementById('bar');
  if (b) b.style.width = Math.round(100 * ph.left / ph.total) + '%';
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
  const g = S.game;
  if (S.screen === 'turn' && g && g.turn && !g.turn.done && !g.turn.paused) { pause(g, Date.now()); saveGame(); render(); }
  else if (GAME_SCREENS.has(S.screen)) { S.menu = true; render(); }
  else if (S.screen === 'players' || S.screen === 'rules' || S.screen === 'results') { go('start'); return; }
  else if (S.screen === 'dicts') { go('players'); }
  else if (S.screen === 'settings') { go('dicts'); }
  else return; // on the home screen "back" works as usual
  Guard.arm();
});

const MEDALS = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];
const FLOWERS = ['\u{1F338}', '\u{1F33C}', '\u{1F337}', '\u{1F33B}', '\u{1F33A}'];
const medal = (place, i) => MEDALS[place - 1] || FLOWERS[i % FLOWERS.length];

// ---------- deleting saves on the start screen ----------
let undoTimer = 0;
function deleteSave(kind) {
  const key = kind === 'game' ? 'game' : 'setup';
  S.undo = { kind, data: Store.get(key, null) };
  Store.del(key);
  if (kind === 'game') S.game = null;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { S.undo = null; if (S.screen === 'start') render(); }, 6000);
  render();
}
function undoDelete() {
  const u = S.undo;
  if (!u) return;
  clearTimeout(undoTimer);
  if (u.data) Store.set(u.kind === 'game' ? 'game' : 'setup', u.data);
  if (u.kind === 'game') S.game = loadGame();
  S.undo = null;
  render();
}
// The first time a deletable button is shown on a touch screen it nudges left once
function hintSwipe() {
  if (S.screen !== 'start' || Store.get('hintSwipe', false)) return;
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
    setTimeout(() => deleteSave(wrap.dataset.kind), 180);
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
  Store.set('recent', rememberWords(Array.isArray(recent) ? recent : [], words));
  S.game = newGame({ names, words, explainSec: st.explain, extraSec: st.extra, wordLang: st.wordLang, seed: newSeed() });
  Store.set('setup', S.setup);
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
function confirmEnd() {
  if (window.confirm(t('confirmEnd'))) { endGame(S.game, Date.now()); saveGame(); go('results'); }
}
function setValue(key, v) {
  const [lo, hi] = RANGE[key];
  S.setup[key] = Math.min(hi, Math.max(lo, v));
}

const ACTIONS = {
  'ui-lang': d => { S.ui.lang = d.v; Store.set('ui', S.ui); render(); },
  sound: () => { S.ui.sound = !S.ui.sound; Store.set('ui', S.ui); if (S.ui.sound) Snd.tick(); render(); },
  go: d => go(d.v),
  new: () => { S.setup = freshSetup(); go('players'); },
  repeat: () => { S.setup = loadSetup(); go('players'); }, // same setup, prefilled, to adjust and start
  'del-save': d => deleteSave(d.kind),
  undo: () => undoDelete(),
  tag: d => { S.setup.names = toggleName(S.setup.names, d.n); render(); },
  forget: d => { if (S.demoNames) S.demoNames = forgetName(S.demoNames, d.n); else Store.set('names', forgetName(nameMemory(), d.n)); render(); },
  continue: () => resumeGame(),
  'add-player': () => {
    if (S.setup.names.length >= LIMITS.maxPlayers) return;
    S.setup.names.push('');
    render();
    const inputs = root.querySelectorAll('.inp');
    inputs[inputs.length - 1].focus();
  },
  'del-player': d => { if (S.setup.names.length > LIMITS.minPlayers) { S.setup.names.splice(+d.i, 1); render(); } },
  shuffle: () => { S.setup.names = shuffle(S.setup.names, RNG); render(); },
  'to-dicts': () => {
    if (dupIndexes(S.setup.names).size) return render();
    S.setup.names = S.setup.names.map(n => n.trim().slice(0, LIMITS.maxName));
    Store.set('names', rememberNames(nameMemory(), S.setup.names));
    go('dicts');
  },
  cell: d => { const s = new Set(S.setup.sel); s.has(d.id) ? s.delete(d.id) : s.add(d.id); S.setup.sel = [...s]; render(); },
  row: d => toggleMany(AGES.map(a => d.theme + '.' + a)),
  col: d => toggleMany(THEMES.themes.map(th => th.id + '.' + d.age)),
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
  'skip-turn': () => { skipTurn(S.game); saveGame(); render(); },
  menu: () => { S.menu = true; render(); },
  'menu-close': () => { S.menu = false; render(); },
  noop: () => { },
  'end-game': () => { S.menu = false; confirmEnd(); },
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
  pause: () => { if (pause(S.game, Date.now())) { saveGame(); render(); } },
  resume: () => { if (resume(S.game, Date.now())) { tickSec = -1; saveGame(); render(); } },
  'end-turn': () => { if (endTurnEarly(S.game, Date.now())) { saveGame(); go('summary'); } },
  toggle: d => { if (toggleResult(S.game, +d.i)) { saveGame(); render(); } },
  confirm: () => {
    const g = S.game;
    if (!confirmTurn(g)) return resumeGame();
    saveGame();
    go(g.over ? 'results' : 'handoff');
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
  if (!el || el.disabled) return;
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
    if (S.screen === 'turn' && g && g.turn && pause(g, Date.now())) render();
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
  S.game = loadGame();
  if (Store.get('names', null) === null) {
    const old = (Store.get('setup', {}) || {}).names;
    Store.set('names', rememberNames([], Array.isArray(old) ? old.filter(n => typeof n === 'string' && !/^(Игрок|Player) \d+$/.test(n.trim())) : []));
  }
  S.setup = loadSetup();
  const demo = /[#&]demo=(\w+)/.exec(location.hash);
  if (demo) return Demo(demo[1]);
  render();
})();

// Demo mode for screenshots and layout checks: #demo=<screen>
function Demo(which) {
  S.ui.sound = false;
  const pool = buildPool(DICTS, Object.keys(DICTS));
  const pick = ['вулкан', 'лабиринт', 'изобретатель', 'секрет', 'обратная связь', 'бритва Оккама'];
  const words = pick.map(ru => pool.find(w => w.ru === ru) || { ru, en: ru, k: wordKey(ru) }).concat(pickWords(pool, 34, [], makeRng(7)));
  const lang = /[#&]lang=(\w+)/.exec(location.hash);
  if (lang) S.ui.lang = lang[1];
  const wl = /[#&]wl=(\w+)/.exec(location.hash);
  const names = S.ui.lang === 'en' ? ['Anna', 'Ben', 'Chloe', 'Dad'] : ['Маша', 'Петя', 'Оля', 'Папа'];
  const g = newGame({ names, words, explainSec: 30, extraSec: 10, wordLang: wl ? wl[1] : 'both', seed: 4 });
  const now = Date.now();
  S.game = g;
  S.setup = Object.assign(loadSetup(), { names: names.slice(), sel: defaultSel() });
  S.demoNames = names.concat(S.ui.lang === 'en' ? ['Grandma', 'Uncle Bob', 'Lisa', 'Tim'] : ['Бабушка', 'Дядя Ваня', 'Лиза', 'Тимур']);
  if (which === 'tags') { S.setup.names = ['', '']; which = 'players'; }
  const rng = makeRng(3);
  const turnAt = (elapsedMs, wordRu) => {
    startTurn(g, now - elapsedMs, rng);
    if (wordRu) { const i = g.words.findIndex(w => w.ru === wordRu); g.hat.push(g.turn.word); g.hat.splice(g.hat.indexOf(i), 1); g.turn.word = i; }
  };
  switch (which) {
    case 'start': case 'players': case 'dicts': case 'settings': case 'rules': S.screen = which; break;
    case 'handoff': S.screen = 'handoff'; break;
    case 'main': turnAt(7000, 'вулкан'); S.screen = 'turn'; break;
    case 'hurry': turnAt(23000, 'лабиринт'); S.screen = 'turn'; break;
    case 'extra': turnAt(32000, 'изобретатель'); S.screen = 'turn'; break;
    case 'over': turnAt(45000, 'изобретатель'); S.screen = 'turn'; break;
    case 'long': turnAt(5000, 'бритва Оккама'); S.screen = 'turn'; break;
    case 'pause': turnAt(16000, 'вулкан'); pause(g, now); S.screen = 'turn'; break;
    case 'summary': turnAt(1000, 'секрет'); g.turn.shownAt = 0; guess(g, now, rng); g.turn.shownAt = 0; guess(g, now, rng); g.turn.shownAt = 0; endTurnEarly(g, now); S.screen = 'summary'; break;
    case 'results':
      for (let i = 0; i < 9 && !g.over; i++) { startTurn(g, now, rng); for (let k = 0; k < 4; k++) { g.turn.shownAt = 0; if (guess(g, now, rng) !== 'next') break; } if (!g.turn.done) endTurnEarly(g, now); confirmTurn(g); }
      endGame(g, now); S.screen = 'results'; break;
    default: S.screen = 'start';
  }
  render();
}
