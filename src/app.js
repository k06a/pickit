// UI of the PICKIT game (the Hat word game). Already loaded above: core (core.js), packing (pack.js),
// languages (i18n.js), all UI texts (TEXT), the theme list (THEMES) and the dictionary index (DICT_INDEX).
// Design rules: colour = phase, emoji = who may speak; the whole turn is one ribbon; consequences are
// written on the control that causes them; no popup hints — screens explain themselves by structure.
const APP_URL = 'https://k06a.github.io/pickit/';
const AGES = THEMES.ages;
const E = {
  SPEAK: '\u{1F5E3}️', ZIP: '\u{1F910}', HAND: '\u{1F64B}', BELL: '\u{1F514}',
  PAUSE: '⏸️', PHONE: '\u{1F4F1}', NO: '\u{1F6AB}', DONE: '✅', TROPHY: '\u{1F3C6}',
  BOOKS: '\u{1F4DA}', HAT: '\u{1F3A9}', HANDS: '\u{1F91D}', TRASH: '\u{1F5D1}️', LOOP: '\u{1F501}',
  SCROLL: '\u{1F4DC}', SEARCH: '\u{1F50D}', PEOPLE: '\u{1F465}',
};
// Ways to explain. The first game explains in words; another round with the same words may go another way
const MODES = {
  words: { e: E.SPEAK, name: 'modeWords', st: 'talks', rule: 'rulesLine' },
  gestures: { e: '\u{1F450}', name: 'modeGestures', st: 'stShows', rule: 'ruleGestures' },
  oneword: { e: '☝️', name: 'modeOneWord', st: 'modeOneWord', rule: 'ruleOneWord' },
  drawing: { e: '✏️', name: 'modeDrawing', st: 'stDraws', rule: 'ruleDrawing' },
};
const MODE_ORDER = ['words', 'gestures', 'oneword', 'drawing'];
const modeOf = g => MODES[(g && g.mode) || 'words'] || MODES.words;
const exE = g => modeOf(g).e; // the explainer's face in this game
// Under the title of game screens in another round: round, same words, and how they are explained
const roundSub = g => (g && g.round > 1 ? `${t('roundSub', { n: g.round })} · ${emo(exE(g))} ${t(modeOf(g).name)}` : '');

// The double signal is drawn as two overlapping bells so it never looks like the single one
const BELL2 = '<span class="b2"><i>\u{1F514}</i><i>\u{1F514}</i></span>';

// ---------- dictionaries: one packed block per theme, unpacked language by language ----------
// The blocks come after the code, in the order of the decks screen, so the game runs while the page is still
// loading: a theme can be used as soon as its block has arrived (Dict.ready). A word has a number, its place among
// all the words in the order of the blocks.
// Inside a block every language is packed on its own (cmColumn in pack.js), and only the languages of the cards
// are unpacked, with Russian and English, by which a word is known. A language is unpacked theme by theme in the
// order of the page, after the languages it leans on (DICT_INDEX.lean); Dict.warm does it ahead, a column at a
// time between the frames, and whatever is asked for earlier is unpacked on the spot.
// The last column of a block is not a language: it says how rare every word is, as one of DICT_INDEX.rare bands of
// about the same number of words (0: the most common). It is unpacked like a language, under the name RARE.
const RARE = '#';
const PARENTS = new Set(Object.values(DICT_INDEX.lean || {}).flat());
const Dict = {
  cells: new Map(), themes: new Map(), order: [], langs: DICT_INDEX.langs, total: 0, arrived: 0,
  models: new Map(), // language → { m: its model while it is being unpacked, at: how many themes are done }
  // the block of a theme is in the page, whole: the parser has moved on to what follows it, or has finished
  here(th) {
    if (th.here) return true;
    if (th.bad) return false;
    const el = document.getElementById('dz-t-' + th.id);
    // the last block has nothing after it but the end mark: a page that broke off in the middle has no mark,
    // and its last block, cut short, never counts
    if (el && (el.nextElementSibling || (document.readyState !== 'loading' && document.getElementById('dz-end')))) th.here = true;
    return !!th.here;
  },
  ready(cell) { const c = this.cells.get(cell); return !!c && this.here(c.theme); },
  // how many themes have arrived, of how many
  progress() { let n = 0; for (const th of this.order) if (this.here(th)) n++; return { n, of: this.order.length }; },
  done() { const p = this.progress(); return p.n === p.of; },
  // the packed columns of a theme, one per language of DICT_INDEX.cols
  codes(th) { return th.codes || (th.codes = cmSplit(base64ToBytes(document.getElementById('dz-t-' + th.id).textContent.trim()), DICT_INDEX.cols.length + (DICT_INDEX.rare ? 1 : 0))); },
  // Unpacks a little more of a language: up to so many lines of its next theme, or of a language that theme leans
  // on. False when there is nothing to do: everything that has arrived is unpacked, or the next block is damaged.
  advance(lang, lines) {
    const rare = lang === RARE && !!DICT_INDEX.rare;
    const at = rare ? DICT_INDEX.cols.length : DICT_INDEX.cols.indexOf(lang), lean = (!rare && DICT_INDEX.lean[lang]) || [];
    if (at < 0) return false;
    let st = this.models.get(lang);
    if (!st) this.models.set(lang, st = { m: null, at: 0, job: null, js: false });
    const th = this.order[st.at];
    if (!th || th.bad || !this.here(th)) return false;
    try {
      if (!st.job) {
        const behind = lean.find(l => !th.bytes[l]);
        if (behind) return this.advance(behind, lines);
        if (!st.m) st.m = Object.assign(rare ? rareModel() : cmModel(lean.length), st.js ? { js: true } : null);
        st.job = cmStart(st.m, th.n, lean.map(l => th.bytes[l]), null, this.codes(th)[at]);
      }
      if (!cmRun(st.job, lines)) return true;
      if (rare) th.rare = rareLevels(st.job.out, th.n, DICT_INDEX.rare); // not a band a line: damaged
      else {
        th.words[lang] = new TextDecoder('utf-8', { fatal: true }).decode(st.job.out).split('\n').slice(0, th.n); // not UTF-8: damaged
        if (PARENTS.has(lang)) th.bytes[lang] = st.job.out;
      }
      st.job = null;
      if (++st.at === this.order.length) st.m = null; // the whole language is unpacked: its model is not needed any more
      return true;
    } catch (e) {
      st.m = st.job = null;
      if (e && e.message === 'cm: no memory' && !st.js) {
        for (const [, other] of this.models) if (!other.job) other.m = null;
        st.at = 0; st.js = true;
        return this.advance(lang, lines);
      }
      // a damaged block: a language cannot go past it, so this theme and those after it stay unavailable, the game goes on
      for (const x of this.order.slice(st.at)) { x.here = false; x.bad = true; }
      return false;
    }
  },
  // the words of a theme in a language, or null while its block is on the way: what is not unpacked yet is, on the spot
  col(th, lang) {
    if (!this.here(th)) return null;
    while (!th.words[lang]) if (!this.advance(lang, 1e9)) return null;
    return th.words[lang];
  },
  text(lang, i) {
    const th = this.order.find(x => i >= x.start && i < x.start + x.n), d = th && this.col(th, lang);
    return (d && d[i - th.start]) || '';
  },
  // the rarity bands of the words of a theme, or null while its block is on the way (or the page has none)
  rare(th) {
    if (!this.here(th)) return null;
    while (!th.rare) if (!this.advance(RARE, 1e9)) return null;
    return th.rare;
  },
  // Unpacks ahead what a game is going to need, a few milliseconds at a time, so that nothing has to wait for it:
  // the languages of the cards (with Russian and English) in every theme that has arrived, and the rarity of the words
  warm() {
    if (this.warming) return;
    const step = () => {
      this.warming = 0;
      const t0 = performance.now();
      for (const lang of new Set(['ru', 'en', ...(cardLangs().length ? cardLangs() : defaultWordLangs()), RARE])) {
        while (this.advance(lang, 40)) if (performance.now() - t0 > 6) { this.warming = setTimeout(step, 0); return; }
      }
    };
    this.warming = setTimeout(step, 0);
  },
};
for (const [id, n] of DICT_INDEX.cells) {
  const tid = id.split('.')[0];
  let th = Dict.themes.get(tid);
  if (!th) { th = { id: tid, at: Dict.order.length, start: Dict.total, n: 0, here: false, bytes: {}, words: {} }; Dict.themes.set(tid, th); Dict.order.push(th); }
  Dict.cells.set(id, { theme: th, start: Dict.total, n });
  th.n += n; Dict.total += n;
}
// Custom dictionaries: words taken from a text file the player loads, kept on this phone. Their words are shown in
// one language only (whatever the file is written in — it is not guessed), so they are an exception to the card
// languages. A deck id "my:<id>"; in the grid they get a box in the 25+ column only.
const MY = 'my:';
function customDicts() {
  if (S.demo) return S.demo.custom || [];
  const l = Store.get('custom', []);
  return Array.isArray(l) ? l.filter(d => d && d.id && Array.isArray(d.words) && d.words.length) : [];
}
const customOf = id => customDicts().find(d => MY + d.id === id);
const hasCell = id => (String(id).startsWith(MY) ? !!customOf(id) : Dict.cells.has(id));
// All the words of a text: line-per-entry lists keep 1–3 word phrases intact; free text extracts unique words
// (any alphabet; 1-char CJK words, ZWNJ/ZWJ, inner apostrophes and hyphens allowed)
const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const WORD_TOKEN = /\p{L}[\p{L}\p{M}\u200c\u200d'’-]*/gu;
const PHRASE_LINE = /^\p{L}[\p{L}\p{M}\u200c\u200d'’-]*(?:\s+\p{L}[\p{L}\p{M}\u200c\u200d'’-]*){0,2}$/u;
function wordsOfText(text) {
  const seen = new Set(), out = [];
  const add = raw => {
    const w = raw.replace(/\s+/g, ' ').replace(/['’-]+(?=\s|$)/g, '').trim();
    const k = w.toLocaleLowerCase();
    if ((!CJK_CHAR.test(w) && w.length < 2) || w.length > 30 || seen.has(k)) return;
    seen.add(k); out.push(w);
  };
  const lines = String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length >= 2 && lines.every(l => l.length <= 30 && PHRASE_LINE.test(l))) {
    for (const l of lines) { add(l); if (out.length >= 20000) break; }
    return out;
  }
  for (const m of String(text).matchAll(WORD_TOKEN)) {
    add(m[0]);
    if (out.length >= 20000) break;
  }
  return out;
}

// ---------- storage (may be unavailable — then the game just remembers nothing) ----------
const Store = {
  get(k, d) { try { const v = localStorage.getItem('hat.v1.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('hat.v1.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }, // false: storage full or off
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
// rare: which words of the chosen decks are played, by how rare they are, as a part of the scale in percent:
// [0, 100] all of them, [0, 90] without the rarest tenth, [75, 100] only the rarest quarter
// The scale is cut into five levels of difficulty, from the everyday words to the exotic ones (RARE_NAMES: the keys
// of their names); RARE_STOPS is where a level ends, in percent of all the words, the commonest first. The levels
// get narrower towards the rare end: a quarter, a quarter, a quarter, 15% and the rarest 10%. A game takes
// neighbouring levels, from one stop to another; by default every level but the last: the rarest tenth is where
// the words nobody at the table knows are, and a game that wants them asks for them.
const RARE_STOPS = [0, 25, 50, 75, 90, 100];
const RARE_NAMES = ['rarEveryday', 'rarFamiliar', 'rarUncommon', 'rarRare', 'rarExotic'];
const DEFAULT_RARE = [0, 90];
const DEFAULT_SETUP = { names: [''], sel: null, wordLangs: null, words: 40, explain: 60, extra: 10, skips: false, rare: DEFAULT_RARE };
// a band of the page, in percent
const RARE_STEP = DICT_INDEX.rare ? 100 / DICT_INDEX.rare : 100;
const allRare = r => !r || (r[0] <= 0 && r[1] >= 100);
// the level of a band: 0 (everyday) … 4 (exotic)
const rareLevel = band => RARE_STOPS.findIndex((x, i) => i > 0 && band * RARE_STEP < x) - 1;
// the stop nearest to a place of the scale: its number, 0 … RARE_STOPS.length − 1
const rareStop = v => RARE_STOPS.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(RARE_STOPS[best] - v) ? i : best), 0);
const PRESETS = { words: [20, 30, 40, 60, 100], explain: [20, 30, 45, 60, 90], extra: [0, 5, 7, 10, 15] };
const RANGE = { words: [5, 300, 5], explain: [5, 300, 5], extra: [0, 60, 1] };
const MAX_GAMES = 5, MAX_SETUPS = 10, MAX_WORD_LANGS = 3;

const firstUiLang = () => localeLangs().find(l => TEXT[l]) || 'en';
const S = {
  screen: 'start',
  ui: Object.assign({ lang: firstUiLang(), sound: true, pinned: null }, Store.get('ui', {})),
  setup: null,
  game: null,
  sheet: null,     // overlay: { type: 'interrupt' | 'end' | 'uilang' | 'wordlang' | 'delplayer', ... }
  custom: {},
  flash: false,
  popWord: null,
  autoPause: '',   // why the current pause started by itself: 'hidden' | 'back'
  undo: null,
  demo: null,      // demo mode keeps its saves in memory and never touches storage
  inputAt: 0,      // taps before this moment belong to the previous screen (double tap) and are ignored
  skipUndo: null,  // the last skipped turn, while it can still be undone
  update: null,    // a new version has been downloaded and waits for its button: { v, notes, shown } (Update)
  news: null,      // the game was updated since the last visit and has not told what is new yet: { v, notes, shown }
};
if (!TEXT[S.ui.lang]) S.ui.lang = 'en';

// The default card languages: the interface language and English
const defaultWordLangs = () => [...new Set([S.ui.lang, 'en'])].filter(l => Dict.langs.includes(l)).slice(0, MAX_WORD_LANGS);
// Card languages shown as buttons in the settings: English, the user's languages and the interface language
function pinnedLangs() {
  const base = [...new Set(['en', ...localeLangs(), S.ui.lang])];
  const list = Array.isArray(S.ui.pinned) ? S.ui.pinned : base;
  return list.filter(l => Dict.langs.includes(l));
}

function defaultSel(langs) {
  const have = [...Dict.cells.keys()];
  const mid = have.filter(id => id.endsWith('.13'));
  const need = langs || defaultWordLangs();
  if (!mid.length) return have;
  if (Dict.done() && poolSize(mid, need, DEFAULT_RARE) < LIMITS.minWords) {
    const avail = have.filter(id => poolSize([id], need, DEFAULT_RARE) > 0);
    if (avail.length) return avail;
  }
  return mid;
}
// Earlier versions had the age columns 6+ 8+ 12+ 16+; they became 7+ 10+ 13+ 16+
const OLD_AGE = { 6: 7, 8: 10, 12: 13 };
const migrateCell = id => String(id).replace(/\.(6|8|12)$/, (m, a) => '.' + OLD_AGE[a]);
function normalizeSetup(src) {
  const s = Object.assign({}, DEFAULT_SETUP, src || {});
  if (!Array.isArray(s.names) || !s.names.length) s.names = DEFAULT_SETUP.names.slice();
  s.names = s.names.slice(0, LIMITS.maxPlayers).map(n => String(n || ''));
  if (!Array.isArray(s.sel)) s.sel = defaultSel();
  s.sel = [...new Set(s.sel.map(migrateCell))].filter(hasCell);
  // older saves kept one value: 'ru' | 'en' | 'both'
  if (!Array.isArray(s.wordLangs)) s.wordLangs = s.wordLang === 'both' ? ['ru', 'en'] : s.wordLang ? [s.wordLang] : defaultWordLangs();
  s.wordLangs = [...new Set(s.wordLangs)].filter(l => Dict.langs.includes(l)).slice(0, MAX_WORD_LANGS);
  if (!s.wordLangs.length) s.wordLangs = defaultWordLangs();
  delete s.wordLang;
  s.skips = !!s.skips;
  {
    // the ends of the rarity range stand on the stops of the scale, at least one level apart
    const r = Array.isArray(s.rare) && s.rare.length === 2 && s.rare.every(Number.isFinite) ? s.rare : DEFAULT_RARE;
    const lo = Math.min(rareStop(r[0]), RARE_STOPS.length - 2), hi = Math.max(rareStop(r[1]), lo + 1);
    s.rare = [RARE_STOPS[lo], RARE_STOPS[hi]];
  }
  for (const k of ['words', 'explain', 'extra']) {
    const [lo, hi] = RANGE[k];
    if (!Number.isFinite(s[k])) s[k] = DEFAULT_SETUP[k];
    s[k] = Math.min(hi, Math.max(lo, Math.round(s[k])));
  }
  return s;
}
// "New game" starts from everything chosen last time: names, decks, card languages, numbers
function freshSetup() {
  const last = (!S.demo && Store.get('draft', null)) || listSetups()[0];
  const s = normalizeSetup(last || { names: [''], sel: defaultSel() });
  s.names = withTrailingRow(filledNames(s.names));
  return s;
}
// The setup being edited is kept on every change, so nothing chosen is lost when the page closes
const SETUP_SCREENS = ['players', 'dicts', 'settings'];
function saveDraft() { if (S.setup && !S.demo && SETUP_SCREENS.includes(S.screen)) Store.set('draft', S.setup); }
function nameMemory() {
  if (S.demo) return S.demo.names;
  const m = Store.get('names', null);
  return Array.isArray(m) ? m.filter(n => typeof n === 'string' && n.trim()) : [];
}
const filledNames = names => names.map(n => n.trim().slice(0, LIMITS.maxName)).filter(Boolean);

// ---------- saves: several unfinished games and previous setups ----------
// (the rarity range is a part of it only when it is not the usual one: the setups saved before it existed keep their names)
const setupSig = s => JSON.stringify([filledNames(s.names), s.sel.slice().sort(), s.wordLangs, s.words, s.explain, s.extra, !!s.skips].concat(!s.rare || String(s.rare) === String(DEFAULT_RARE) ? [] : [s.rare]));
// A saved game must be complete enough to show, otherwise it is dropped
const validGame = g => !!(g && g.v === 1 && Array.isArray(g.players) && g.players.length >= 2
  && g.players.every(p => p && typeof p.name === 'string') && Array.isArray(g.words) && Array.isArray(g.hat) && g.hat.every(i => g.words[i])
  && Array.isArray(g.history) && g.history.every(h => h && g.players[h.e] && g.players[h.g] && Array.isArray(h.res) && h.res.every(r => r && g.words[r.w]))
  && (!g.turn || (g.players[g.turn.e] && g.players[g.turn.g] && (g.turn.word == null || g.words[g.turn.word]))));
function listGames() {
  if (S.demo) return S.demo.games;
  const list = Store.get('games', []);
  return (Array.isArray(list) ? list : []).filter(g => validGame(g) && !g.over);
}
function listSetups() {
  if (S.demo) return S.demo.setups;
  const list = Store.get('setups', []);
  return (Array.isArray(list) ? list : []).filter(s => s && Array.isArray(s.names) && Array.isArray(s.sel) && s.sel.some(id => hasCell(migrateCell(id))));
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
function dropGame(g) { if (g) putGames(listGames().filter(x => x.id !== g.id)); }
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
const setupOfGame = g => g.setup || { names: g.players.filter(p => !p.anon).map(p => p.name), wordLangs: gameLangs(g), words: g.words.length, explain: g.explainSec, extra: g.extraSec, skips: !!g.skips };

// ---------- texts ----------
const isRtl = () => !!(LANG[S.ui.lang] && LANG[S.ui.lang].rtl);
function t(key, vars) {
  const L = TEXT[S.ui.lang] || TEXT.en;
  let s = L[key] !== undefined ? L[key] : TEXT.en[key] !== undefined ? TEXT.en[key] : key;
  if (isRtl()) s = String(s).replace(/→/g, '←').replace(/↩/g, '↪');
  if (vars) s = String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));
  return s;
}
const forms = key => (TEXT[S.ui.lang] && TEXT[S.ui.lang][key]) || TEXT.en[key];
// a number and its word never break apart
// A number with its noun, joined by a no-break space: "5 words"; a language whose number goes elsewhere writes {n}
// in its forms ("maneno {n}"), and the space next to {n} in the form is made a no-break one too
const pl = (n, formsKey) => {
  const f = plural(S.ui.lang, n, forms(formsKey)), num = fmtNum(n, S.ui.lang); // 2961 words → "2,961 words"
  return f.includes('{n}') ? f.replace(/ ?\{n\} ?/, m => m.replace(/ /g, '\u00a0').replace('{n}', num)) : num + '\u00a0' + f;
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const up = s => { try { return String(s).toLocaleUpperCase(S.ui.lang); } catch (e) { return String(s).toUpperCase(); } };
const themeName = th => (TEXT[S.ui.lang] && TEXT[S.ui.lang].themes && TEXT[S.ui.lang].themes[th.id]) || TEXT.en.themes[th.id] || th.title;
const groupName = gr => (TEXT[S.ui.lang] && TEXT[S.ui.lang].groups && TEXT[S.ui.lang].groups[gr.id]) || TEXT.en.groups[gr.id] || gr.title;
const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const num1 = x => { try { return (Math.round(x * 10) / 10).toLocaleString(S.ui.lang); } catch (e) { return String(Math.round(x * 10) / 10); } };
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

// Pool of the selected cells without repeated words (the key is the normalised Russian word)
// The words of the chosen decks that exist in every chosen card language: a word a language has no translation for
// (yet, or at all) is simply left out, so a language can be played while its translation is still growing
// range: the part of the rarity scale that is played ([from, to] in percent); a word is in when its band lies
// inside. The words of a custom dictionary have no rarity and are always in.
// tally: an array that gets the number of the words of every level (the words of the dictionaries of the page only)
const cardLangs = () => (S.setup && S.setup.wordLangs) || [];
const rareRange = () => (S.setup && S.setup.rare) || DEFAULT_RARE;
function pool(sel, langs, range, tally) {
  const seen = new Set(), out = [];
  const need = (langs || cardLangs()).filter(l => Dict.langs.includes(l)); // Russian too: some concepts have no Russian word
  const [lo, hi] = range || rareRange(), any = allRare([lo, hi]) || !DICT_INDEX.rare, banded = !!DICT_INDEX.rare && (!any || !!tally);
  for (const id of sel) {
    if (String(id).startsWith(MY)) {
      const d = customOf(id);
      for (const w of (d ? d.words : [])) { const k = '~' + w.toLocaleLowerCase(); if (!seen.has(k)) { seen.add(k); out.push({ k, c: id, own: w }); } }
      continue;
    }
    const c = Dict.cells.get(id), ru = c && Dict.col(c.theme, 'ru'), en = ru && Dict.col(c.theme, 'en');
    const cols = en ? need.map(l => Dict.col(c.theme, l)) : [];
    const band = en && banded ? Dict.rare(c.theme) : null;
    if (!en || cols.some(col => !col) || (banded && !band)) continue; // no such deck, or its theme is still on the way
    for (let i = c.start, j = c.start - c.theme.start; i < c.start + c.n; i++, j++) {
      if (band && !any && (band[j] * RARE_STEP < lo || (band[j] + 1) * RARE_STEP > hi)) continue; // too common or too rare for this game
      const k = wordKey(ru[j] || '') || (en[j] ? '=' + en[j].toLowerCase() : ''); // a concept without Russian: keyed by its English
      if (k && !seen.has(k) && cols.every(col => col[j])) { seen.add(k); out.push({ i, k, c: id }); if (tally && band) tally[rareLevel(band[j])]++; }
    }
  }
  return out;
}
let poolCache = { key: '', size: 0 };
function poolSize(sel, langs, range) {
  const key = sel.slice().sort().join(',') + '|' + (langs || cardLangs()).join(',') + '|' + (range || rareRange()).join('-') + '|' + Dict.progress().n;
  if (poolCache.key !== key) poolCache = { key, size: pool(sel, langs, range).length };
  return poolCache.size;
}
// How many words of the chosen decks every level of difficulty has, wherever the knobs of the slider stand: the
// lengths of the segments of its track
let levelCache = { key: '', sizes: null };
function levelSizes(sel, langs) {
  const key = sel.slice().sort().join(',') + '|' + (langs || cardLangs()).join(',') + '|' + Dict.progress().n;
  if (levelCache.key !== key) {
    const sizes = RARE_NAMES.map(() => 0);
    pool(sel, langs, [0, 100], sizes);
    levelCache = { key, sizes };
  }
  return levelCache.sizes;
}
// Texts of a game word in a card language; older saves keep ru/en directly on the word
const gameLangs = g => (Array.isArray(g.wordLangs) && g.wordLangs.length ? g.wordLangs : g.wordLang === 'both' ? ['ru', 'en'] : [g.wordLang || 'ru']);
const wordText = (w, lang) => (w.t && w.t['*']) || (w.t && w.t[lang]) || w[lang] || (w.t && w.t.en) || w.en || (w.t && w.t.ru) || w.ru || '';

// Expected length of a game for the settings screen. The usual pace (words per minute of explaining) is learned
// from finished games on this phone, 4 per minute until then; players with statistics count with their own speed.
function estimate(st) {
  const words = Math.min(st.words, poolSize(st.sel, st.wordLangs, st.rare)) || 0;
  const pace = Math.max(1, Number(Store.get('pace', 4)) || 4);
  const typed = filledNames(st.names);
  const seats = normalizedNames(st.names).map((nm, i) => (i < typed.length ? nm : null)); // default labels have no stats
  const turns = Math.max(1, estimateTurns({ words, explainSec: st.explain, names: seats, stats: currentStats(), pace }));
  const minutes = Math.max(1, Math.round(turns * (st.explain + st.extra + 25) / 60));
  const n = normalizedNames(st.names).length;
  const lo = Math.floor(turns / n), hi = Math.ceil(turns / n);
  const each = lo === hi ? pl(lo, 'timesForms') : `${lo}\u2060–\u2060${pl(hi, 'timesForms')}`; // the range never breaks apart
  return t('cons', { t: pl(turns, 'turnForms'), m: minutes, e: each });
}
function learnPace(g) {
  if (S.demo || g.history.length < 2 || !g.explainSec || g.round > 1) return; // known words are guessed faster
  const sec = g.history.reduce((s, h) => s + turnSeconds(g, h), 0), guessed = guessedCount(g);
  if (sec <= 0) return;
  const pace = guessed / (sec / 60);
  const old = Number(Store.get('pace', pace)) || pace;
  Store.set('pace', Math.round((old * 0.5 + pace * 0.5) * 10) / 10);
}
// ---------- the analytics log (its format is described in core.js and never changes) ----------
// Every finished game, rename and deletion goes into the log; statistics, ratings and charts are computed from it.
// The statistics in storage are only a cache of what the log says, recomputed on every start, so a new way of
// counting applies to all past games.
function readLog() {
  if (S.demo) return S.demo.log || [];
  const l = Store.get('log', null);
  return Array.isArray(l) ? l : [];
}
function writeLog(log) {
  const st = foldLog(log);
  if (S.demo) { S.demo.log = log; S.demo.stats = st; return true; }
  if (!Store.set('log', log)) return false; // the statistics cache must never get ahead of the log
  Store.set('stats', st);
  return true;
}
const currentStats = () => (S.demo ? S.demo.stats : Store.get('stats', null));
const nowIso = () => new Date().toISOString();
// Versions before the log kept only the statistics: they go into the log once, as its first entry
function migrateLog() {
  if (S.demo) return;
  const log = Store.get('log', null);
  if (Array.isArray(log)) return Store.set('stats', foldLog(log));
  const st = Store.get('stats', null);
  writeLog(st && st.players && Object.keys(st.players).length ? [{ t: 'baseline', v: LOG_V, at: nowIso(), stats: st }] : []);
}
// A finished game goes into the log once; the rating moves of the results screen come from the same numbers
function recordStats(g) {
  if (S.demo || g.statsDone || !g.history.length) return;
  const log = readLog(), entry = gameEntry(g, nowIso());
  const r = addGameToStats(foldLog(log), gameOfEntry(entry));
  g.elo = r.deltas;
  g.moves = r.moves;
  g.statsDone = writeLog(log.concat(entry)); // not saved (storage full): the results still show, nothing half-written
}

// ---------- sound, vibration, screen ----------
function vib(p) { if (S.ui.sound) try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } }
const Snd = {
  ctx: null, failed: 0, renew: false, checkedAt: 0, awake: false, asleep: false, nap: 0,
  make() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const old = this.ctx;
    playbackSession(); // again here, inside a touch, before the engine is made: some versions take it only then
    this.ctx = new AC();
    this.failed = 0; this.renew = false;
    if (old && old.state !== 'closed') { try { const p = old.close(); if (p && p.catch) p.catch(() => { }); } catch (e) { } } // phones allow only a few
    return this.ctx;
  },
  resume() { try { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => { }); } catch (e) { } },
  // before every sound: an engine exists and has been asked to run (a sound from a timer cannot do more)
  ensure() {
    if (!this.ctx || this.ctx.state === 'closed') this.make();
    if (this.ctx && this.ctx.state !== 'running') this.resume();
    this.asleep = false;
    this.rest();
    return this.ctx;
  },
  // An iPhone shows a speaker in the Dynamic Island for as long as a page keeps a sound engine running. The clock
  // of a turn needs it running (ticks and bells come from a timer); everywhere else it is put to sleep a moment
  // after the last sound and woken by the next one, which there always follows a touch.
  keep(awake) {
    this.awake = awake;
    if (awake) { if (this.ctx || S.ui.sound) this.ensure(); } else this.rest();
  },
  rest() {
    clearTimeout(this.nap);
    if (this.awake) return;
    this.nap = setTimeout(() => {
      if (this.awake || !this.ctx || this.ctx.state !== 'running') return;
      this.asleep = true;
      try { const p = this.ctx.suspend(); if (p && p.catch) p.catch(() => { }); } catch (e) { }
    }, 2500); // the longest bell rings for under two seconds
  },
  // on every touch, the only moment a phone lets a page start or restart its sound: look at the engine and
  // resume it, or make a new one if it is dead (see audioHealth); after a return to the page always a new one
  touch() {
    if (!S.ui.sound) return;
    const wall = performance.now();
    if (wall - this.checkedAt < 300) return; // one touch fires several events
    this.checkedAt = wall;
    try {
      if (this.asleep && !this.renew) return; // put to sleep on purpose: the next sound wakes it
      const todo = this.renew ? 'rebuild' : audioHealth(this.ctx ? this.ctx.state : null, this.failed);
      if (todo === 'rebuild') { this.make(); this.resume(); this.asleep = false; this.rest(); return; }
      if (todo === 'resume') { this.failed++; this.resume(); } else this.failed = 0;
    } catch (e) { }
  },
  // the page comes back from the background, a call or a locked screen: the engine may be dead while saying it
  // runs, so the next touch makes a new one; until then ask the old one to go on
  back() { if (this.ctx) { this.renew = true; if (S.ui.sound) this.resume(); } },
  unlock() { try { this.ensure(); } catch (e) { } },
  tone(f, d, v = 0.3, at = 0, type = 'sine') {
    if (!S.ui.sound) return;
    try {
      const c = this.ensure();
      if (!c) return;
      const t0 = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + d + 0.05);
    } catch (e) { }
  },
  // a struck bell: inharmonic partials that die away at different speeds
  bell(f, at, v, d) {
    for (const [k, a, dk] of [[1, 1, 1], [2, 0.6, 0.75], [2.76, 0.45, 0.6], [5.4, 0.25, 0.4], [8.93, 0.12, 0.25]]) this.tone(f * k, d * dk, v * a, at);
  },
  start() { this.tone(523, 0.14, 0.25); this.tone(784, 0.22, 0.25, 0.12); },
  tick(extra) { this.tone(extra ? 1050 : 1400, 0.06, extra ? 0.16 : 0.13, 0, 'square'); },
  guessed() { this.tone(988, 0.1, 0.25); this.tone(1319, 0.18, 0.25, 0.08); },
  skip() { this.tone(330, 0.12, 0.25, 0, 'triangle'); this.tone(220, 0.2, 0.25, 0.09, 'triangle'); },
  // The phone goes from hand to hand, so everybody should hear where the game is: a pause steps down, going on
  // steps up, a turn that ends without the bell closes with three notes down, a game ends with a rise.
  pause() { this.tone(659, 0.12, 0.22); this.tone(440, 0.24, 0.22, 0.11); },
  go() { this.tone(440, 0.12, 0.22); this.tone(659, 0.22, 0.24, 0.11); },
  miss() { this.tone(294, 0.14, 0.24, 0, 'triangle'); this.tone(196, 0.28, 0.24, 0.1, 'triangle'); },
  over() { this.tone(784, 0.12, 0.22); this.tone(659, 0.12, 0.22, 0.11); this.tone(523, 0.3, 0.24, 0.22); },
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i === 3 ? 0.5 : 0.14, 0.25, i * 0.12)); this.tone(1319, 0.5, 0.14, 0.36); },
  signal() { this.bell(880, 0, 0.32, 1.8); vib(300); },
  double() { this.bell(1175, 0, 0.3, 0.8); this.bell(1175, 0.17, 0.32, 1.3); vib([120, 70, 120]); },
};
// iOS: the sound of the game must be heard with the ring switch on silent too, like a game's, so the page asks for
// a "playback" session ("ambient" and "transient" ones are muted by that switch: on most phones, no sound at all).
// It is set once: changing the kind of session while playing interrupts the sound.
const playbackSession = () => { try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { } };
playbackSession();
for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, () => Snd.touch(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) Snd.back(); });
window.addEventListener('pageshow', () => Snd.back());
window.addEventListener('focus', () => Snd.back());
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
const soundBtn = () => `<button class="ic" data-act="sound" aria-label="${esc(t('sound'))}"><svg><use href="#${S.ui.sound ? 'snd' : 'sndoff'}"/></svg></button>`;
// The flag of the language button is drawn once into a picture cropped to its visible pixels. Centred as a
// picture, it sits exactly in the middle of the circle whatever the emoji font, its baseline and line height,
// and the scale of the screen. Without canvas (or if nothing was drawn) the emoji is shown as text.
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const flagPics = {};
function flagPic(flag) {
  if (flag in flagPics) return flagPics[flag];
  let url = '';
  try {
    const F = 96, N = F * 2, c = document.createElement('canvas');
    c.width = c.height = N;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.font = `${F}px ${EMOJI_FONT}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(flag, F, F);
    const d = x.getImageData(0, 0, N, N).data;
    let top = N, bottom = -1, left = N, right = -1;
    for (let y = 0; y < N; y++) {
      for (let i = 0; i < N; i++) {
        if (d[(y * N + i) * 4 + 3] < 16) continue;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (i < left) left = i;
        if (i > right) right = i;
      }
    }
    if (bottom >= top && right >= left) {
      const o = document.createElement('canvas');
      o.width = right - left + 1; o.height = bottom - top + 1;
      o.getContext('2d').drawImage(c, left, top, o.width, o.height, 0, 0, o.width, o.height);
      url = o.toDataURL('image/png');
    }
  } catch (e) { url = ''; }
  return (flagPics[flag] = url);
}
function langBtn() {
  const flag = langFlag(S.ui.lang), pic = flag && flagPic(flag);
  const inner = pic ? `<img class="flagpic" src="${pic}" alt="">` : `<i class="e">${flag || S.ui.lang.toUpperCase()}</i>`;
  return `<button class="ic lang" data-act="open-uilang" aria-label="${esc(t('langBtn'))}: ${esc(langLabel(S.ui.lang))}">${inner}</button>`;
}
const iconBtn = (act, inner, label, v) => `<button class="ic" data-act="${act}"${v ? ` data-v="${v}"` : ''} aria-label="${esc(label || act)}">${inner}</button>`;
const BACK = '<svg class="flip"><use href="#back"/></svg>'; // mirrored in right-to-left languages
const PAUSE_ICON = '<i></i><i></i>';
const SP = '<span class="sp"></span>';
function top(left, title, sub) {
  return `<div class="top"><div class="tl">${left}</div><div class="tt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="tr2">${langBtn()}${soundBtn()}</div></div>`;
}
const TICKS = 3; // three ticks before the bell and before the double bell: the last seconds of both parts of a turn
// The turn ribbon: explain part, 🔔, answer-only part, double bell; the cursor shows "we are here"
function ribbon(mainS, extraS, pos, opts) {
  const o = opts || {}, total = mainS + extraS, p = Math.min(1, Math.max(0, pos / total)) * 100;
  const extra = extraS ? `<i class="o${o.pulse ? ' pulse' : ''}" style="flex:${extraS}"></i>` : '';
  const bell = extraS ? `<span class="mk" style="left:${(mainS / total * 100).toFixed(1)}%">\u{1F514}</span>` : '';
  return `<div class="rib" aria-hidden="true"><i class="g" style="flex:${mainS}"></i>${extra}`
    + `<span class="past" id="past" style="width:${p.toFixed(1)}%"></span>${bell}<span class="mk end" style="left:100%">${BELL2}</span>`
    + `${o.nocur ? '' : `<span class="cur" id="cur" style="left:${p.toFixed(1)}%"></span>`}</div>`;
}
function band(color, icon, title, clock, rib, extraCls) {
  const clk = clock == null ? '' : `<div class="clock" id="clock">${clock}</div>`;
  return `<div class="band ${color} ${extraCls || ''}"><div class="band-row"><div class="band-t">${emo(icon)}<span>${title}</span></div>${clk}</div>${rib || ''}</div>`;
}
// How a turn goes, in the turn bar itself: the same bar that runs during the turn, with the bells where they
// ring and, under each part, who may speak (the explainer's face first, the guesser's second) and how long
function flowCaps(mainS, extraS, face) {
  const cap = (cls, face, sec) => `<span class="fc ${cls}"><span class="fe">${emo(face)}${emo(E.HAND)}</span><b>${t('secs', { s: sec })}</b></span>`;
  return `<div class="fcap">${cap('g', face || E.SPEAK, mainS)}${extraS ? cap('o', E.ZIP, extraS) : ''}</div>`;
}
const flow = (mainS, extraS) => `<div class="flow" id="flow">${ribbon(mainS, extraS, 0, { nocur: true })}${flowCaps(mainS, extraS)}</div>`;
// The hat upside down with the words of the hat sticking out of it as paper slips; the count is written on it
function hatOfWords(n) {
  const ROOT = 127, k = Math.min(n, 24), rnd = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
  let slips = '';
  for (let i = 0; i < k; i++) {
    const f = k === 1 ? 0.5 : i / (k - 1), x = 100 + (f - 0.5) * 66 + (rnd(i) - 0.5) * 6;
    const a = (f - 0.5) * 78 + (rnd(i + 50) - 0.5) * 12, len = 58 + rnd(i + 99) * 34;
    // the slips stand inside the hat: their roots are below the near edge of the opening, which is drawn over them
    slips += `<rect x="${(x - 5).toFixed(1)}" y="${(ROOT - len).toFixed(1)}" width="10" height="${len.toFixed(1)}" rx="2.5" transform="rotate(${a.toFixed(1)} ${x.toFixed(1)} ${ROOT})"/>`;
  }
  const fs = String(n).length > 2 ? 30 : 38;
  return `<svg viewBox="0 0 200 200" role="img" aria-label="${esc(t('inHat', { n }))}">`
    + `<path d="M44 118 L39 182 Q100 204 161 182 L156 118Z" fill="#14121A"/>`
    + `<path d="M44.6 126 Q100 146 155.4 126 L154.3 141 Q100 162 45.7 141Z" fill="#F5B82E"/>`
    + `<path d="M57 148 L55 176" stroke="#fff" stroke-opacity=".22" stroke-width="7" stroke-linecap="round"/>`
    + `<text x="100" y="166" dominant-baseline="central" text-anchor="middle" font-size="${fs}" font-weight="900" fill="#F5B82E">${n}</text>`
    + `<ellipse cx="100" cy="116" rx="84" ry="17" fill="#14121A"/><ellipse cx="100" cy="114" rx="52" ry="10" fill="#2E2A38"/>`
    + `<g fill="#fff" stroke="#14121A" stroke-width="2">${slips}</g>`
    + `<path d="M48 114 A52 10 0 0 0 152 114 L184 116 A84 17 0 0 1 16 116Z" fill="#14121A"/></svg>`;
}
const role = (kind, icon, name, status) =>
  `<div class="role ${kind}">${emo(icon)}<div><div class="nm">${esc(name)}</div><div class="st">${status}</div></div></div>`;
const roles = (a, b) => `<div class="roles">${a}${b}</div>`;
function cardHtml(w, langs, pop) {
  if (w.t && w.t['*']) langs = [langs[0]]; // a word of a custom dictionary: one language
  return `<div class="wordcard ${pop ? 'pop' : ''} n${langs.length}" id="card">${langs.map(l =>
    `<div class="lang">${langs.length > 1 ? `<span class="lg"><i class="e">${langFlag(l)}</i> ${l.toUpperCase()}</span>` : ''}<div class="word" lang="${l}" dir="auto">${esc(wordText(w, l))}</div></div>`).join('')}</div>`;
}
const hatMeta = n => `<span>${HAT()} ${t('inHat', { n: `<b>${n}</b>` })}</span>`;
const MEDALS = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];
const FLOWERS = ['\u{1F338}', '\u{1F33C}', '\u{1F337}', '\u{1F33B}', '\u{1F33A}'];
const medal = (place, i) => MEDALS[place - 1] || FLOWERS[i % FLOWERS.length];
// Places in the rating table that changed with this game: ▲ up, ▼ down, 🆕 first time in the table;
// players who did not play this game but were passed are shown greyed
function movesHtml(g) {
  const rows = Array.isArray(g.moves) ? g.moves : [];
  if (!rows.length) return '';
  const chip = r => r.was == null ? `<span class="ch new" role="img" aria-label="${esc(t('newInRating'))}">${emo('\u{1F195}')}</span>`
    : r.was > r.place ? `<span class="ch up" role="img" aria-label="${esc(t('wasPlace', { n: r.was }))}">▲${r.was - r.place}</span>`
      : r.was < r.place ? `<span class="ch down" role="img" aria-label="${esc(t('wasPlace', { n: r.was }))}">▼${r.place - r.was}</span>`
        : '<span class="ch same" aria-hidden="true">=</span>';
  const row = r => `<div class="mv${r.played ? '' : ' out'}"><b class="pl">${r.place}</b>${chip(r)}<span class="nm">${esc(r.name)}</span>`
    + `${r.played && r.was != null && r.was > r.place ? emo('\u{1F389}') : ''}</div>`;
  return `<div class="card moves" id="moves"><h4>${emo(E.TROPHY)} ${t('ratingPlaces')}</h4>${rows.map(row).join('')}`
    + `<button class="link" data-act="open-ratings">${t('allRatings')}</button></div>`;
}

// Words per minute game after game for everybody on one chart. A tag per person shows or hides their line, a
// switch chooses explaining 🗣️ or guessing 🙋. Each game is a dot, the line is the average of the person's last
// games (the progress through the noise). One axis from zero, game numbers along the bottom (right to left in RTL).
// A tap, a drag or the arrow keys pick a game; the readout above lists its date and everybody's numbers.
// Colours follow the person (the order they first played), never the rank: categorical slots 1–8, validated
// with the data-viz palette checker; from the 9th person on, grey.
const CHART_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const CH = { W: 320, H: 150, l: 22, r: 10, t: 10, b: 20 };
const niceTop = v => { const s = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100]; return s.find(x => x >= v) || Math.ceil(v / 50) * 50; };
const chartState = () => Object.assign({ mode: 'ex', off: [] }, S.ui.chart || {});
function chartData() {
  const people = logTimeline(readLog()).filter(p => p.points.length);
  const dates = new Map();
  let N = 0;
  const rows = people.map((p, i) => {
    p.points.forEach(q => { dates.set(q.n, q.at); N = Math.max(N, q.n); });
    const series = speedSeries(p.points).map((r, j) => Object.assign(r, { n: p.points[j].n }));
    return { name: p.name, key: p.key, color: CHART_COLORS[i] || '#8C8473', rows: series };
  });
  return { N, dates, people: rows };
}
function chartGeom(d) {
  const st = chartState(), shown = d.people.filter(p => !st.off.includes(p.key)), rt = rtl();
  const top = niceTop(Math.max(1, ...shown.flatMap(p => p.rows.map(r => r[st.mode])).filter(v => v != null)));
  const x0 = rt ? CH.r : CH.l, x1 = CH.W - (rt ? CH.l : CH.r);
  const X = n => { const f = d.N <= 1 ? 0.5 : (n - 1) / (d.N - 1); return rt ? x1 - (x1 - x0) * f : x0 + (x1 - x0) * f; };
  const Y = v => CH.t + (CH.H - CH.t - CH.b) * (1 - v / top);
  return { st, shown, top, X, Y, x0, x1, rt };
}
function chartReadout(d, n) {
  const { st, shown } = chartGeom(d);
  const at = d.dates.get(n);
  let day = '';
  try { day = at ? new Date(at).toLocaleDateString(S.ui.lang, { day: 'numeric', month: 'short' }) : ''; } catch (e) { day = ''; }
  const vals = shown.map(p => [p, p.rows.find(r => r.n === n)]).filter(([, r]) => r && r[st.mode] != null)
    .map(([p, r]) => `<span class="rv"><i class="lk" style="background:${p.color}"></i>${esc(p.name)} <b>${num1(r[st.mode])}</b></span>`).join('');
  return `<span class="mut">${t('gameN', { n })}${day ? ' · ' + esc(day) : ''} · ${t('wpm')}</span>${vals}`;
}
function teamChart() {
  const d = chartData();
  S.chart = d;
  if (!d.N) return '';
  const { st, shown, top, X, Y, x0, x1, rt } = chartGeom(d);
  const pick = S.chartN && S.chartN <= d.N ? S.chartN : d.N; // the picked game stays picked when the chart is redrawn
  const grid = [0, top / 2, top].map(v => `<line class="gl" x1="${x0}" x2="${x1}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join('');
  const lab = v => `<text x="${rt ? CH.W - 2 : 2}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="${rt ? 'end' : 'start'}">${num1(v)}</text>`;
  const xlab = n => `<text x="${X(n).toFixed(1)}" y="${CH.H - 4}" text-anchor="middle">${n}</text>`;
  const dotR = d.N > 40 ? 2.5 : 3.5;
  const lines = shown.map(p => {
    const pts = p.rows.filter(r => r[st.mode] != null);
    const line = pts.length > 1 ? `<polyline class="tl" style="stroke:${p.color}" points="${pts.map(r => `${X(r.n).toFixed(1)},${Y(r[st.mode + 'T']).toFixed(1)}`).join(' ')}"/>` : '';
    const dots = pts.map(r => `<circle class="dt${r.n === pick ? ' on' : ''}" data-n="${r.n}" style="fill:${p.color}" cx="${X(r.n).toFixed(1)}" cy="${Y(r[st.mode]).toFixed(1)}" r="${dotR}"/>`).join('');
    return line + dots;
  }).join('');
  const tags = d.people.map(p => {
    const on = !st.off.includes(p.key);
    return `<button class="ptag${on ? ' on' : ''}" data-act="chart-person" data-k="${esc(p.key)}" aria-pressed="${on}"><i class="lk" style="background:${on ? p.color : 'transparent'};border-color:${p.color}"></i>${esc(p.name)}</button>`;
  }).join('');
  const modes = ['ex', 'gu'].map(m => `<button class="chip sm${st.mode === m ? ' on' : ''}" data-act="chart-mode" data-v="${m}" aria-pressed="${st.mode === m}">${emo(m === 'ex' ? E.SPEAK : E.HAND)} ${t(m === 'ex' ? 'explains' : 'answers')}</button>`).join('');
  const list = p => p.rows.filter(r => r[st.mode] != null).map(r => `${r.n}: ${num1(r[st.mode])}`).join(', ');
  const aria = shown.map(p => `${p.name} — ${list(p)}`).join('; ');
  return `<div class="card tchart" id="tchart"><div class="tc-head"><h4>${t('wpm')}</h4><div class="tc-modes">${modes}</div></div>`
    + `<div class="tc-r" aria-live="polite">${chartReadout(d, pick)}</div>`
    + `<svg viewBox="0 0 ${CH.W} ${CH.H}" tabindex="0" role="img" aria-label="${esc(t('wpm') + ': ' + aria)}">${grid}${lab(0)}${lab(top)}${xlab(1)}${d.N > 1 ? xlab(d.N) : ''}`
    + `<line class="xh" x1="${X(pick).toFixed(1)}" x2="${X(pick).toFixed(1)}" y1="${CH.t}" y2="${CH.H - CH.b}"/>${lines}</svg>`
    + `<div class="tc-tags">${tags}</div></div>`;
}
// Version, build date and time (in the player's time zone) and a link to the release tag, under the rules
function buildLine() {
  if (typeof BUILD === 'undefined') return '';
  let at = BUILD.at;
  try { at = new Date(BUILD.at).toLocaleString(S.ui.lang, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { }
  return `<p class="ver">PICKIT <a href="${esc(BUILD.tag)}" target="_blank" rel="noopener">v${esc(BUILD.version)}</a> · ${esc(at)}</p>`;
}

// A player's words per minute over all games, explaining and guessing, as text in their card
function speedLine(ex, gu) {
  if (ex == null && gu == null) return '';
  return `<p class="mut">${emo(E.SPEAK)} ${ex == null ? '—' : num1(ex)} · ${emo(E.HAND)} ${gu == null ? '—' : num1(gu)} · ${t('wpm')}</p>`;
}
// Picks game n on the chart: moves the hairline, lifts that game's dots, updates the readout
function pickGame(n) {
  const d = S.chart, box = root.querySelector('#tchart');
  if (!d || !d.N || !box) return;
  n = Math.max(1, Math.min(d.N, n));
  box.dataset.n = n;
  S.chartN = n;
  const x = chartGeom(d).X(n).toFixed(1), xh = box.querySelector('.xh');
  xh.setAttribute('x1', x); xh.setAttribute('x2', x);
  box.querySelectorAll('.dt').forEach(c => c.classList.toggle('on', +c.dataset.n === n));
  box.querySelector('.tc-r').innerHTML = chartReadout(d, n);
}
function gameAt(clientX) {
  const d = S.chart, svg = root.querySelector('#tchart svg');
  if (!d || !d.N || !svg) return 1;
  const b = svg.getBoundingClientRect(), { x0, x1, rt } = chartGeom(d), f = ((clientX - b.left) * CH.W / b.width - x0) / (x1 - x0);
  return 1 + Math.round((rt ? 1 - f : f) * (d.N - 1));
}

// A word line for lists: the first card language big, the second one small
function wordLine(g, w) {
  const langs = gameLangs(g);
  return `${esc(wordText(w, langs[0]))}${langs[1] ? `<small>${esc(wordText(w, langs[1]))}</small>` : ''}`;
}

// Time to the next signal and its icon, for the pause screen
function untilNext(g, ph) {
  return `${fmt(ph.left)}<small>${t('until')} ${ph.phase === 'main' && g.extraSec ? E.BELL : BELL2}</small>`;
}

// ---------- screens ----------
const SCREENS = {
  start() {
    const games = listGames(), setups = listSetups();
    // a save wears a big sign of what it does, for the whole button: continue a game ▶ or play a setup again ↻
    const SAVE_ICON = {
      game: '<svg class="si play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4.2v15.6a1 1 0 0 0 1.5.86l12.4-7.8a1 1 0 0 0 0-1.7L9 3.34a1 1 0 0 0-1.5.86z" fill="currentColor"/></svg>',
      setup: '<svg class="si" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.05 15.07A7.5 7.5 0 1 1 14.57 5.45" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M18.3 6.8L15.2 2.4L13.1 8.2Z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
    };
    // Saves can be deleted: swipe left on touch screens, ✕ with a mouse; an undo toast follows
    const item = (kind, id, cls, act, title, sub) => `<div class="swipe" data-k="${esc(safeKey(`s:${kind}:${id}`))}" data-kind="${kind}" data-id="${esc(id)}"><div class="swipe-bg" aria-hidden="true">${emo(E.TRASH)}${t('delete')}</div>`
      + `<button class="btn sv ${cls}" data-act="${act}" data-id="${esc(id)}">${SAVE_ICON[kind]}<b>${title.replace(/^[\u25B6\u21BB]\uFE0F?\s*/, '')}</b><small>${esc(sub)}</small></button>`
      + `<button class="del" data-act="del-save" data-kind="${kind}" data-id="${esc(id)}" aria-label="${esc(t('deleteLabel'))}">✕</button></div>`;
    const when = x => { const a = x.savedAt ? ago(x.savedAt, Date.now(), S.ui.lang) : ''; return a ? a + ' · ' : ''; }; // "2 days ago · …"
    const items = games.map(g => item('game', g.id, 'go', 'continue', t('continueItem'),
      when(g) + t('continueSub', { n: g.turn ? g.turn.no : turnNo(g), h: hatAfterTurn(g), names: g.players.map(p => p.name).join(', ') })))
      .concat(setups.map(s => item('setup', s.id, '', 'repeat', t('repeatItem'),
        when(s) + t('setupSub', { d: pl(s.sel.map(migrateCell).filter(hasCell).length, 'dictForms'), w: s.words, names: normalizedNames(s.names).join(', ') }))));
    const saves = items.length ? `<div class="lbl">${t('saved')}</div><div class="saves" data-kl="saves">${items.join('')}</div>` : '';
    const undo = S.undo ? `<div class="toast" role="status"><span>${t(S.undo.kind === 'game' ? 'deletedGame' : 'deletedSetup')}</span><button data-act="undo">${t('undo')}</button></div>` : '';
    // A new version is offered here only, between games, and only when it is already on the phone (Update): its
    // number, what is new in it and the button. A game that was updated without the button says so once, here too.
    const up = S.update, was = !up && S.news;
    const newsBtn = cls => `<button class="${cls}" data-act="whats-new">${t('whatsNewBtn')}</button>`;
    const fresh = up ? `<div class="toast two${up.shown ? ' still' : ''}" role="status" id="update"><span>${up.v ? t('updateVer', { v: esc(up.v) }) : t('updateReady')}</span>`
      + `<span class="tbs">${up.notes.length ? newsBtn('quiet') : ''}<button data-act="update">${t('updateBtn')}</button></span></div>`
      : was ? `<div class="toast two${was.shown ? ' still' : ''}" role="status" id="updated"><span>${t('updatedTo', { v: esc(was.v) })}</span><span class="tbs">${newsBtn('')}</span></div>` : '';
    if (up || was) (up || was).shown = true;
    const toast = fresh + undo;
    // the ratings and "how to play" are two round buttons in the corner, across from the language and the sound
    const corner = `<button class="ic emj" data-act="open-ratings" aria-label="${esc(t('ratings'))}">${emo(E.TROPHY)}</button><button class="ic emj" data-act="go" data-v="rules" aria-label="${esc(t('howTo'))}">${emo('\u2753')}</button>`;
    return `<div class="scr start">
      ${top(corner, '')}
      ${/* The hat stands still; "new game" and the saves are one list that starts at the bottom and scrolls up over
            the hat, fading out before it reaches the buttons of the top row */''}
      <div class="stack" style="--lst:${[4.875, 11.5, 16.125, 18.25][Math.min(items.length, 3)]}rem">
        <div class="hero col">${HAT('hat-xl')}<h1 class="logo">${t('appName')}</h1><p class="tag">${t('tagline')}</p></div>
        <div class="sscroll ${items.length > 2 ? 'more' : ''}" id="sscroll"><div class="lift"></div><button class="btn ink" data-act="new">${t('newGame')}</button>${saves}</div>
      </div>
      ${toast ? `<div class="foot">${toast}</div>` : ''}
    </div>`;
  },

  players() {
    S.setup.names = withTrailingRow(S.setup.names);
    const names = S.setup.names, memory = nameMemory();
    const dups = dupIndexes(names);
    const keys = listKeys(names, 'p', true);
    const rows = names.map((n, i) => playerRow(n, i, names.length, dups.has(i), keys[i])).join('');
    const tags = stableOrder('tags', memory.filter(n => hasName(names, n)).concat(memory.filter(n => !hasName(names, n)))); // the players of this game first
    return `<div class="scr">
      ${top(iconBtn('go', BACK, t('back'), 'start'), t('playersTitle'), t('step', { a: 1 }))}
      <div class="body">
        <div class="plist" id="plist" data-kl="players">${rows}</div>
        ${memory.length ? `<div class="lbl">${t('knownNames')}</div><div class="tags" data-kl="tags">${tags.map(n => `<span class="ntag ${hasName(names, n) ? 'on' : ''}" data-k="${esc(safeKey('t:' + n.trim().toLocaleLowerCase()))}" data-n="${esc(n)}"><button class="tx" data-act="tag" data-n="${esc(n)}">${esc(n)}</button><button class="xx" data-act="ask-del-player" data-n="${esc(n)}" aria-label="${esc(t('deleteQ', { name: n }))}">✕</button></span>`).join('')}</div>` : ''}
      </div>
      <div class="foot">
        <p class="fnote" id="pcount">${t('playersFoot', { n: pl(filledNames(names).length, 'playersForms') })}</p>
        <p class="err" id="dup" ${dups.size ? '' : 'hidden'}>${t('dupNames')}</p>
        <button class="btn ink" data-act="to-dicts" id="next" ${dups.size || filledNames(names).length < LIMITS.minPlayers ? 'disabled' : ''}>${t('nextDicts')}</button>
      </div>
    </div>`;
  },

  dicts() {
    const sel = new Set(S.setup.sel);
    // only the ages that have words get a column (a new age appears once its decks exist)
    const cols = AGES.filter(a => THEMES.themes.some(th => hasCell(th.id + '.' + a)));
    const head = `<div class="gr h" id="agehead"><span class="all">${t('topic')}</span>${cols.map(a => `<button class="agecol" data-act="col" data-age="${a}">${a}+</button>`).join('')}</div>`;
    const groups = (THEMES.groups || []).map(gr => {
      const themes = THEMES.themes.filter(th => th.group === gr.id && cols.some(a => hasCell(th.id + '.' + a)));
      if (!themes.length) return '';
      const rows = themes.map((th, i) => {
        const wait = themeHere(th.id) ? '' : ' disabled'; // its words are still on the way: the boxes wake up when they arrive
        const cells = cols.map(a => {
          const id = th.id + '.' + a;
          if (!hasCell(id)) return '<span class="bx none"></span>';
          return `<button class="bx ${sel.has(id) ? 'on' : ''}" data-act="cell" data-id="${id}" aria-label="${esc(themeName(th))} ${a}+"${wait}></button>`;
        }).join('');
        return `<div class="gr tree ${i === themes.length - 1 ? 'last' : ''}${wait ? ' wait' : ''}" data-th="${th.id}"><button class="th" data-act="row" data-theme="${th.id}"${wait}>${emo(th.emoji)}<span class="tn">${esc(themeName(th))}</span></button>${cells}</div>`;
      }).join('');
      // a box per age in the group's own row: all the topics of the group in that column at once
      const boxes = cols.map(a => {
        const ids = themes.map(th => th.id + '.' + a).filter(hasCell);
        if (!ids.length) return '<span class="bx none"></span>';
        // all the topics of the group in this column are chosen, some of them (half a mark), or none
        const on = ids.filter(id => sel.has(id)).length;
        return `<button class="bx ${on === ids.length ? 'on' : on ? 'part' : ''}" data-act="gcol" data-group="${gr.id}" data-age="${a}" aria-label="${esc(groupName(gr))} ${a}+" aria-pressed="${on === ids.length ? 'true' : on ? 'mixed' : 'false'}"${ids.some(id => Dict.ready(id)) ? '' : ' disabled'}></button>`;
      }).join('');
      return `<div class="grp"><div class="gr gh"><button class="th" data-act="group" data-group="${gr.id}"${themes.some(th => themeHere(th.id)) ? '' : ' disabled'}>${emo(gr.emoji)}<span class="tn">${esc(groupName(gr))}</span></button>${boxes}</div>${rows}</div>`;
    }).join('');
    const mine = customDicts().map((d, i, all) => {
      const id = MY + d.id, ren = S.renamingDict && S.renamingDict.id === d.id;
      const name = ren ? `<input class="rn" id="rnd" value="${esc(S.renamingDict.value)}" maxlength="40" autocomplete="off" enterkeyhint="done" aria-label="${esc(t('renameQ', { name: d.name }))}">`
        : `<span class="tn">${esc(d.name)}</span><small class="mut">${d.words.length}</small>`;
      const tools = ren ? `<button class="x ok" data-act="rename-dict-ok" aria-label="${esc(t('saveName'))}">✓</button><button class="x" data-act="rename-dict-cancel" aria-label="${esc(t('cancel'))}">✕</button>`
        : `<button class="x ed" data-act="rename-dict" data-id="${esc(d.id)}" aria-label="${esc(t('renameQ', { name: d.name }))}">${emo('✏️')}</button><button class="x" data-act="ask-del-dict" data-id="${esc(d.id)}" aria-label="${esc(t('deleteQ', { name: d.name }))}">✕</button>`;
      // the name spreads over the empty age columns: the only box is the last one (25+)
      const cells = `<button class="bx ${sel.has(id) ? 'on' : ''}" data-act="cell" data-id="${esc(id)}" aria-label="${esc(d.name)}"></button>`;
      return `<div class="gr tree my ${i === all.length - 1 ? 'last' : ''}"><div class="th">${emo('📄')}${name}${tools}</div>${cells}</div>`;
    }).join('');
    const myGroup = `<div class="grp"><div class="gr gh"><span class="th">${emo('📂')}<span class="tn">${t('customGroup')}</span></span></div>${mine}`
      + `<div class="gr up"><button class="link" data-act="upload-dict">＋ ${t('uploadDict')}</button>${S.custErr ? `<span class="err">${t('customEmpty')}</span>` : ''}</div></div>`
      + '<input type="file" id="dictfile" accept=".txt,.csv,.tsv,.md,.json,text/plain" hidden>';
    return `<div class="scr" style="--ages:${cols.length}">
      ${top(iconBtn('go', BACK, t('back'), 'players'), t('dictsTitle'), t('step', { a: 2 }))}
      <div class="body dbody">${head}<div class="dgrid">${groups}${myGroup}</div></div>
      <div class="foot">${rarityRow()}<div class="dfoot" id="dfoot">${dictsFoot()}</div></div>
    </div>`;
  },

  settings() {
    const waiting = decksOnTheWay(S.setup.sel);
    const st = S.setup;
    const size = poolSize(st.sel, st.wordLangs, st.rare);
    const chips = (key) => {
      const v = st[key], presets = PRESETS[key], isCustom = !presets.includes(v), open = !!S.custom[key];
      const btns = presets.map(p => `<button class="chip ${v === p && !open ? 'on' : ''}" data-act="set" data-k="${key}" data-v="${p}">${key === 'extra' && p === 0 ? t('none') : p}</button>`).join('');
      const cust = `<button class="chip ${isCustom || open ? 'on' : ''}" data-act="custom" data-k="${key}">${isCustom && !open ? v : t('custom')}</button>`;
      const step = open ? `<div class="stepper"><button class="chip" data-act="step" data-k="${key}" data-d="-1">−</button><b>${v}</b><button class="chip" data-act="step" data-k="${key}" data-d="1">+</button></div>` : '';
      return `<div class="chips">${btns}${cust}</div>${step}`;
    };
    const full = st.wordLangs.length >= MAX_WORD_LANGS;
    const langChips = stableOrder('chips', [...new Set([...st.wordLangs, ...pinnedLangs()])]).map(l => { // the chosen ones first
      const on = st.wordLangs.includes(l);
      return `<button class="chip lc ${on ? 'on' : ''} ${!on && full ? 'off' : ''}" data-k="c:${l}" data-act="wlang" data-v="${l}" title="${esc(langLabel(l))}"><i class="e">${langFlag(l)}</i>${esc(LANG[l] ? LANG[l].self : l)}</button>`;
    }).join('') + `<button class="chip lc add" data-k="c:+" data-act="open-wordlang" aria-label="${esc(t('addLang'))}">+</button>`;
    return `<div class="scr">
      ${top(iconBtn('go', BACK, t('back'), 'dicts'), t('settingsTitle'), t('step', { a: 3 }))}
      <div class="dsum top">${emo(E.BOOKS)}<div><b>${pl(st.sel.length, 'dictForms')}</b><br>${t('wordsCard', { n: pl(size, 'wordForms') })}</div><button class="link" data-act="go" data-v="dicts">${t('change')}</button></div>
      <div class="body">
        <div class="lbl">${t('wordLangs')}</div>
        <div class="lchips" data-kl="lchips">${langChips}</div>
        <div class="lbl">${emo(E.HAT)}${t('wordsInHat')}</div>
        ${chips('words')}
        ${size > 0 && st.words > size ? `<p class="hint">${t('onlyWords', { n: pl(size, 'wordForms') })}</p>` : ''}
        <div class="lbl"><span class="dot g"></span>${emo(E.SPEAK)}${t('explainTime')}</div>
        ${chips('explain')}
        <div class="lbl"><span class="dot o"></span>${emo(E.BELL)}${t('extraTime')}</div>
        ${chips('extra')}
        <button class="chip tgl ${st.skips ? 'on' : ''}" data-act="skips" aria-pressed="${!!st.skips}"><span class="box">${st.skips ? '✓' : ''}</span><span>⏭ ${t('skipOpt')} ${emo(E.SPEAK)}</span></button>
        <div class="gap"></div>
        <div class="lbl">${t('flowTitle')}</div>
        ${flow(st.explain, st.extra)}
      </div>
      <div class="foot">${waiting ? loadBar() : ''}<div class="cons" id="cons">${estimate(st)}</div><button class="btn ink" data-act="start-game" ${size && !waiting ? '' : 'disabled'}>${t('startGame')}</button></div>
    </div>`;
  },

  // The four screens of a turn — handing the phone over, the turn, the pause, the end of the turn — share one frame:
  // the title, the time band, the two players, the main area, one line of state and the main button, always in the
  // same places and sizes. What changes is the colour and what the main area holds; lesser actions live inside
  // the main area, never next to the main button.
  handoff() {
    const g = S.game, P = g.players, { e, g: gu } = pairFor(g, g.t);
    const less = S.skipUndo ? `<div class="toast" role="status"><span>${t('skipped', { name: esc(S.skipUndo.name) })}</span><button data-act="unskip">${t('undo')}</button></div>`
      : `<button class="link mut" data-act="skip-turn">${t('skipTurn')}</button>`;
    return `<div class="scr turn dark handoff">
      ${top(iconBtn('back-setup', BACK, t('back')), t('turn', { n: turnNo(g) }), roundSub(g))}
      ${band('grey legend', E.PAUSE, t('timeStopped'), fmt(mainMs(g)), ribbon(g.explainSec, g.extraSec, 0))}
      ${roles(role('nx ex', exE(g), P[e].name, t('pickIt')), role('wait gu', E.HAND, P[gu].name, t('getIt')))}
      <div class="stage">${flowCaps(g.explainSec, g.extraSec, exE(g))}<p class="over">${emo(E.PHONE)}${t('phoneTo')} <b>${esc(up(P[e].name))}</b></p><div class="circle">${hatOfWords(g.hat.length)}</div>${less}</div>
      <p class="ruleline">${emo(g.mode && g.mode !== 'words' ? exE(g) : E.NO)} ${t(modeOf(g).rule)}</p>
      <div class="actions"><button class="btn gold" data-act="start-turn">${esc(t('imStart', { name: up(P[e].name) }))}</button></div>
    </div>`;
  },

  turn() {
    const g = S.game, tr = g.turn, P = g.players, ex = P[tr.e].name, gu = P[tr.g].name, langs = gameLangs(g);
    const now = Date.now(), ph = phaseOf(g, now), pos = elapsed(tr, now) / 1000;
    const guessed = tr.log.filter(r => r.ok).length;
    if (tr.paused) {
      const state = S.autoPause ? `<p class="ruleline">${t(S.autoPause === 'back' ? 'autoBack' : 'autoHidden')}</p>`
        : `<div class="meta"><span>${t('guessedN', { n: guessed })}</span>${hatMeta(g.hat.length)}</div>`;
      return `<div class="scr turn dark paused">
        ${top(SP, t('turn', { n: tr.no }), roundSub(g))}
        ${band('grey', E.PAUSE, t('paused'), untilNext(g, ph), ribbon(g.explainSec, g.extraSec, pos))}
        ${roles(role('wait', exE(g), ex, t(modeOf(g).st)), role('wait', E.HAND, gu, t('answers')))}
        <div class="wordcard closed">${HAT()}<p>${t('wordHidden')}</p>
          <div class="less three">
            <button class="btn sm ghost" data-act="end-turn"><span class="gi pause"><i></i><i></i></span><span>${t('endTurn')}</span></button>
            <button class="btn sm ghost" data-act="end-game"><span class="gi stop"><i></i></span><span>${t('endGame')}</span></button>
            <button class="btn sm ghost" data-act="ask-leave"><span class="gi"><svg><use href="#home"/></svg></span><span>${t('toMenu')}</span></button>
          </div></div>
        ${state}
        <div class="actions"><button class="btn gold" data-act="resume">${t('resumeTurn')}</button></div>
      </div>`;
    }
    const key = phaseKey(g, ph);
    S.phaseKey = key;
    const w = g.words[tr.word];
    const pop = S.popWord !== tr.word;
    S.popWord = tr.word;
    const flash = S.flash ? 'flash' : '';
    S.flash = false;
    if (ph.phase === 'main') {
      const hurry = key === 'main-h';
      return `<div class="scr turn">
        ${top(iconBtn('pause', PAUSE_ICON, t('pauseBtn')), t('turn', { n: tr.no }), roundSub(g))}
        ${band('green', exE(g), t('explainNow'), fmt(ph.left), ribbon(g.explainSec, g.extraSec, pos, { pulse: hurry }), (hurry ? 'hurry ' : '') + flash)}
        ${roles(role('ok', exE(g), ex, t(modeOf(g).st)), role('ok', E.HAND, gu, t('answers')))}
        ${cardHtml(w, langs, pop)}
        <div class="meta"><span>${t('guessedN', { n: guessed })}</span>${hatMeta(g.hat.length)}</div>
        <div class="actions${g.skips ? ' sk' : ''}">${g.skips ? `<button class="btn skip" data-act="skipword">⏭ ${t('skipWord')}<small>−1</small></button>` : ''}<button class="btn ok" data-act="guess">${t('gotIt')}</button></div>
      </div>`;
    }
    if (ph.phase === 'extra') {
      return `<div class="scr turn t-orange">
        ${top(iconBtn('pause', PAUSE_ICON, t('pauseBtn')), t('turn', { n: tr.no }), roundSub(g))}
        ${band('orange', E.BELL, t('quietAnswer'), fmt(ph.left), ribbon(g.explainSec, g.extraSec, pos), flash)}
        ${roles(role('no', E.ZIP, ex, t('noTalk')), role('ok', E.HAND, gu, t('answers')))}
        ${cardHtml(w, langs, pop)}
        <div class="meta"><span>${t('guessedN', { n: guessed })}</span>${hatMeta(g.hat.length)}</div>
        <div class="actions"><button class="btn ok" data-act="guess">${t('gotIt')}<small>${t('andTurnEnds')}</small></button></div>
      </div>`;
    }
    return `<div class="scr turn t-red">
      ${top(SP, t('turn', { n: tr.no }), roundSub(g))}
      ${band('red', BELL2, t('timeUp'), fmt(0), ribbon(g.explainSec, g.extraSec, g.explainSec + g.extraSec), flash)}
      ${roles(role('no', E.ZIP, ex, t('noTalk')), role('no', E.ZIP, gu, t('noAnswer')))}
      ${cardHtml(w, langs, pop)}
      <p class="ask">${t('didGuess', { name: esc(up(gu)) })}</p>
      <div class="actions yn"><button class="btn no" data-act="answer" data-v="0">${t('no')}<small>${t('noSub')}</small></button><button class="btn ok" data-act="answer" data-v="1">${t('yes')}<small>${t('yesSub')}</small></button></div>
    </div>`;
  },

  summary() {
    const g = S.game, tr = g.turn, P = g.players, n = P.length;
    const ok = tr.log.filter(r => r.ok).length, sk = tr.log.filter(r => r.skip).length;
    const hatN = hatAfterTurn(g);
    // A mark that may be corrected is a button; the others (the words before the last in a game without skipping:
    // "Got it" was the only way past them) are plain text, so the eye sees what answers to a tap.
    const fix = tr.log.map((_, i) => canFix(g, i));
    const rows = tr.log.map((r, i) => {
      const inner = `<span>${wordLine(g, g.words[r.w])}</span><span class="pill ${r.ok ? 'ok' : 'back'}">${r.skip ? '⏭ −1' : r.ok ? t('okPill') : t('backPill')}</span>`;
      return fix[i] ? `<button class="row" data-act="toggle" data-i="${i}">${inner}</button>` : `<div class="row fixed">${inner}</div>`;
    }).join('');
    // the hint names what can be tapped: any word, or only the last one
    const hint = !fix.some(Boolean) ? '' : fix.every(Boolean) ? t('fixHint') : t('fixHintLast');
    // Who is next is not shown here: this screen may still show the last word, so it must not be handed on.
    // The next screen (the handoff) says who takes the phone.
    const btn = hatN === 0 ? `<button class="btn ink" data-act="confirm">${t('toResults')}</button>`
      : `<button class="btn ink" data-act="confirm">${esc(up(t('endTurn')))}<small>${t('leftInHat', { n: hatN })}</small></button>`;
    const state = hatN === 0 ? `<p class="next"><b>${t('hatEmpty')}</b></p>` : `<p class="fnote">${hint}</p>`;
    return `<div class="scr turn done">
      ${top(SP, t('summaryTitle', { n: tr.no }), roundSub(g))}
      ${band('ink', E.DONE, t('turnOver'), '', ribbon(g.explainSec, g.extraSec, g.explainSec + g.extraSec, { nocur: true }))}
      ${roles(`<div class="role pts">${emo(exE(g))}<div><div class="nm">${esc(P[tr.e].name)}</div><div class="st">${ok - sk < 0 ? '−' + (sk - ok) : '+' + (ok - sk)}</div></div></div>`,
              `<div class="role pts">${emo(E.HAND)}<div><div class="nm">${esc(P[tr.g].name)}</div><div class="st">+${ok}</div></div></div>`)}
      <div class="stage words">${rows ? `<div class="list">${rows}</div>` : `<p class="fnote">${t('noWords')}</p>`}</div>
      ${state}
      <div class="actions">${btn}</div>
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
    const hard = hardWords(g, 5);
    // the hardest words in three columns — how many people met the word, in how many turns, how long it was on the
    // card — with the largest of each column lit; guessed or back in the hat is shown only in games with skipping
    // time is compared the way it is shown, in whole seconds: words that took the same number of seconds are lit together
    const hval = (h, k) => (k === 'ms' ? (h.ms > 0 ? Math.max(1, Math.round(h.ms / 1000)) : 0) : h[k]);
    const hmax = k => Math.max(...hard.map(h => hval(h, k)));
    const hcell = (h, k, text) => `<span class="n">${hval(h, k) > 0 && hval(h, k) === hmax(k) ? `<span class="mx">${text}</span>` : text}</span>`;
    const hardHtml = hard.length ? `<div class="card${g.skips ? ' sk' : ''}" id="hard"><div class="hw h"><h4>${t('hardWords')}</h4><span class="n">${emo('\u{1F465}')}</span><span class="n">${emo(E.LOOP)}</span><span class="n">${emo('\u23F1\uFE0F')}</span>${g.skips ? '<span></span>' : ''}</div>${hard.map(h =>
      `<div class="hw"><span class="hw1">${wordLine(g, g.words[h.w])}</span>${hcell(h, 'people', h.people)}${hcell(h, 'tries', h.tries)}${hcell(h, 'ms', h.ms > 0 ? t('secs', { s: hval(h, 'ms') }) : '—')}${g.skips ? `<span class="pill ${h.ok ? 'ok' : 'back'}">${h.ok ? '✓' : isRtl() ? '↪' : '↩'}</span>` : ''}</div>`).join('')}</div>` : '';
    const sub = [roundSub(g), t('gameSub', { w: pl(guessed, 'wordForms'), t: pl(g.history.length, 'turnForms') })].filter(Boolean).join(' · ');
    return `<div class="scr">
      ${top(iconBtn('go', '<svg><use href="#home"/></svg>', t('toMenu'), 'start'), t('gameOver'), sub)}
      <div class="body">
        <div class="grow col win">${HAT()}${head}</div>
        <div class="table"><div class="tr h"><i></i><b class="tl">${t('player')}</b><span>${emo(exE(g))}</span><span>${emo(E.HAND)}</span><span class="tl">${t('total')}</span></div>${rows}</div>
        ${fair ? `<p class="tnote">${fair}</p>` : ''}
        <p class="tnote">${t('legend')}${g.hat.length ? ' · ' + t('leftInHat', { n: g.hat.length }) : ''}</p>
        ${hardHtml}
        ${movesHtml(g)}
        <button class="btn sm ghost" data-act="go" data-v="history"><span class="line">${emo(E.SCROLL)} ${t('historyBtn')}</span></button>
      </div>
      <div class="foot">
        <div class="pair"><button class="btn gold" data-act="again">${t('repeat')}<small>${emo(E.LOOP)} ${t('sameWords')}</small></button>
        <button class="btn ink" data-act="repeat">${t('repeat')}<small>${t('newWords')}</small></button></div>
        <button class="btn ghost" data-act="new">${t('newGame')}</button></div>
      </div>
    </div>`;
  },

  // Who explained what to whom, how long each word took and whether it was guessed
  history() {
    const g = S.game, P = g.players;
    const turns = g.history.map(h => {
      const ok = h.res.filter(r => r.ok).length;
      const rows = h.res.map(r => `<div class="hrow"><span class="hw1">${wordLine(g, g.words[r.w])}</span><span class="hs">${r.ms != null ? t('secs', { s: Math.max(1, Math.round(r.ms / 1000)) }) : '—'}</span><span class="pill ${r.ok ? 'ok' : 'back'}">${r.ok ? '✓' : r.skip ? '⏭' : isRtl() ? '↪' : '↩'}</span></div>`).join('');
      return `<div class="hturn"><div class="hhead"><b>${t('historyTurn', { n: h.no })}</b><span>${emo(exE(g))} ${esc(P[h.e].name)} ${isRtl() ? '←' : '→'} ${emo(E.HAND)} ${esc(P[h.g].name)}</span><strong>+${ok}</strong></div>${rows || `<p class="fnote">${t('noWords')}</p>`}</div>`;
    }).join('');
    return `<div class="scr">
      ${top(iconBtn('go', BACK, t('back'), 'results'), t('historyTitle'), t('gameSub', { w: pl(guessedCount(g), 'wordForms'), t: pl(g.history.length, 'turnForms') }))}
      <div class="body">${turns}</div>
    </div>`;
  },

  // Elo ratings and statistics of all players across all games on this phone
  ratings() {
    const stats = currentStats();
    const table = playerTable(stats);
    const md = i => `<i class="md">${i < 3 ? MEDALS[i] : FLOWERS[i % FLOWERS.length]}</i>`;
    const head = (p, i) => S.renaming && statKey(S.renaming.from) === statKey(p.name)
      ? `<div class="prow1 edit">${md(i)}<input class="rn${S.renaming.err ? ' bad' : ''}" id="rn" value="${esc(S.renaming.value)}" maxlength="${LIMITS.maxName}" autocomplete="off" enterkeyhint="done" aria-label="${esc(t('renameQ', { name: p.name }))}">`
        + `<button class="x ok" data-act="rename-ok" aria-label="${esc(t('saveName'))}">✓</button><button class="x" data-act="rename-cancel" aria-label="${esc(t('cancel'))}">✕</button></div>`
        + (S.renaming.err ? `<p class="err">${esc(S.renaming.err)}</p>` : '')
      : `<div class="prow1">${md(i)}<b>${esc(p.name)}</b><button class="x ed" data-act="rename" data-n="${esc(p.name)}" aria-label="${esc(t('renameQ', { name: p.name }))}">${emo('✏️')}</button>`
        + `<strong>${p.elo}</strong><button class="x" data-act="ask-del-player" data-n="${esc(p.name)}" aria-label="${esc(t('deleteQ', { name: p.name }))}">✕</button></div>`;
    const cards = table.map((p, i) => `<div class="pcard" data-k="${esc(safeKey('r:' + statKey(p.name)))}">${head(p, i)}`
      + `<p class="mut">${pl(p.games, 'gameForms')} · ${pl(p.wins, 'winForms')}</p>` + speedLine(p.exWpm, p.guWpm)
      + (p.best ? `<p class="mut">${emo(E.HANDS)} ${t('bestPair', { name: esc(p.best.name), n: num1(p.best.wpm) })}</p>` : '') + `</div>`).join('');
    const sum = stats && stats.games ? t('ratingsSum', { g: pl(stats.games, 'gameForms'), w: pl(stats.words, 'guessedWordsForms') }) : '';
    const bkp = `<div class="bkp">${cards || customDicts().length ? `<button class="link" data-act="export-backup">${t('exportBtn')}</button>` : ''}`
      + `<button class="link" data-act="import-backup">${t('importBtn')}</button></div>`
      + (S.backupMsg ? `<p class="${S.backupErr ? 'err' : 'fnote'}" id="bkpmsg">${t(S.backupErr ? 'backupErr' : 'backupOk')}</p>` : '')
      + '<input type="file" id="backupfile" accept=".json,application/json" hidden>';
    return `<div class="scr">
      ${top(iconBtn('go', BACK, t('back'), S.ratingsFrom || 'start'), t('ratingsTitle'), sum)}
      <div class="body" data-kl="ratings">${cards ? teamChart() + cards : `<p class="fnote">${t('noStats')}</p>`}${bkp}</div>
    </div>`;
  },

  rules() {
    const st = S.setup || normalizeSetup(listSetups()[0] || {});
    return `<div class="scr">
      ${top(iconBtn('go', BACK, t('back'), 'start'), t('rulesTitle'))}
      <div class="body">
        <div class="step w">${emo(E.PHONE)}<div><b>${t('r1t')}</b>${t('r1')}</div></div>
        <div class="step g">${emo(E.SPEAK)}<div><b>${t('r2t', { s: st.explain })}</b>${t('r2')}</div></div>
        ${st.extra ? `<p class="conn">${emo(E.BELL)} ${t('signal')}</p>
        <div class="step o">${emo(E.ZIP)}<div><b>${t('r3t', { s: st.extra })}</b>${t('r3')}</div></div>` : ''}
        <p class="conn">${emo(BELL2)} ${t('double')}</p>
        <div class="step r"><i class="e b2w">${BELL2}</i><div><b>${t('r4t')}</b>${t('r4')}</div></div>
        <div class="step k">${emo(E.DONE)}<div><b>${t('r5t')}</b>${t('r5')}</div></div>
        <p class="loop">${emo(E.LOOP)} ${t('loop')}</p>
        <div class="rules light"><p>${emo(E.NO)}<span>${t('cant')}</span></p><p>${emo(E.HAT)}<span>${t('stays')}${st.skips ? '' : ' ' + t('noSkip')}</span></p>${st.skips ? `<p>${emo('⏭')}<span>${t('allowSkip')}</span></p>` : ''}</div>
        <div class="note">${t('points')}</div>
        ${buildLine()}
      </div>
      <div class="foot"><button class="btn ink" data-act="go" data-v="start">${t('gotItBtn')}</button></div>
    </div>`;
  },
};

// the clock of a turn is running: the explaining or the answer-only time, not paused
function turnTicking() {
  const g = S.game;
  if (S.screen !== 'turn' || !g || !g.turn || g.turn.paused || g.turn.done) return false;
  const ph = phaseOf(g, Date.now()).phase;
  return ph === 'main' || ph === 'extra';
}
// ---------- dictionaries that are still loading ----------
const themeHere = id => { const th = Dict.themes.get(id); return !!th && Dict.here(th); };
// some of the chosen decks have not arrived yet
const decksOnTheWay = sel => sel.some(id => !String(id).startsWith(MY) && hasCell(id) && !Dict.ready(id));
// how much of the dictionaries has arrived: a bar with a count, shown only while they load
function loadBar() {
  const p = Dict.progress();
  if (p.n === p.of) return '';
  return `<div class="dload" id="dload" role="progressbar" aria-valuemin="0" aria-valuemax="${p.of}" aria-valuenow="${p.n}"><span class="bar"><i style="width:${Math.round(p.n / p.of * 100)}%"></i></span><b>${emo(E.HAT)} ${p.n} / ${p.of}</b></div>`;
}
// The difficulty slider of the decks screen: a track of five coloured segments, one for a level, from the everyday
// words (green) to the exotic ones (red). A segment is as long as its level has words in the chosen decks, so the
// track shows what the choice is made of: children's decks are mostly green, the decks for adults mostly red. Two
// knobs stand where segments meet and at the ends; what lies between them is played, the rest fades. The right
// knob moved left leaves the rare words out, the left knob moved right leaves the common ones out. Above the track:
// "Difficulty:" and the names of the levels that are in.
// The slider stays out of the part of the foot that is redrawn when a theme arrives, so a redraw never takes a
// knob from under the finger: it is changed in place (rarityDraw).
const RARE_MIN = 6; // the shortest segment, in percent of the track: an empty level can still be seen and taken
const rareStops = () => S.setup.rare.map(rareStop); // where the two knobs stand: the numbers of their stops
const rareNames = () => RARE_NAMES.map(k => t(k));
function rarityName(lo, hi) {
  const names = rareNames();
  return hi - lo === 1 ? names[lo] : `${names[lo]} – ${names[hi - 1]}`;
}
// where the stops stand on the track, in percent: every level gets RARE_MIN and its share of the rest
function rarePlaces() {
  const sizes = levelSizes(S.setup.sel.filter(hasCell)), total = sizes.reduce((a, b) => a + b, 0), n = sizes.length;
  // nothing is chosen (or nothing has arrived yet): the shares of the levels among all the words
  const share = sizes.map((x, i) => (total ? x / total : (RARE_STOPS[i + 1] - RARE_STOPS[i]) / 100));
  const at = [0];
  share.forEach((x, i) => at.push(Math.round((at[i] + RARE_MIN + (100 - n * RARE_MIN) * x) * 100) / 100));
  at[n] = 100;
  return at;
}
let rarAt = null; // where the stops are drawn now
function rarityRow() {
  if (!DICT_INDEX.rare) return '';
  const [lo, hi] = rareStops(), n = RARE_STOPS.length - 1, names = rareNames(), title = t('difficulty'), label = esc(title.replace(/\s*[:：]\s*$/, ''));
  const at = rarAt || (rarAt = rarePlaces()); // as it was drawn before: rarityDraw moves it to where it belongs now
  const knob = (end, i) => `<b class="rk ${end ? 'hi' : 'lo'}" role="slider" tabindex="0" data-end="${end}" aria-label="${label}" aria-valuemin="${end ? 1 : 0}" aria-valuemax="${end ? n : n - 1}" aria-valuenow="${i}" aria-valuetext="${esc(names[end ? i - 1 : i])}"></b>`;
  const segs = names.map((nm, i) => `<i class="sg s${i}${i >= lo && i < hi ? ' in' : ''}" style="width:${Math.round((at[i + 1] - at[i]) * 100) / 100}%"></i>`).join('');
  return `<div class="rar" id="rar" role="group" aria-label="${label}" style="--lo:${at[lo]};--hi:${at[hi]}"><div class="rh"><span>${title}</span><b id="rarv">${esc(rarityName(lo, hi))}</b></div><div class="rt" id="rart"><div class="rb">${segs}</div>${knob(0, lo)}${knob(1, hi)}</div></div>`;
}
// Brings the slider that is on the screen to the choice of decks and to the range: the lengths of the segments, the
// places of the knobs, the levels that are in and their names
function rarityDraw() {
  const el = root.querySelector('#rar');
  if (!el) return;
  void el.offsetWidth; // drawn where it was: from there the segments and the knobs slide to their places
  const at = rarAt = rarePlaces(), [lo, hi] = rareStops(), names = rareNames();
  el.style.setProperty('--lo', at[lo]);
  el.style.setProperty('--hi', at[hi]);
  el.querySelectorAll('.sg').forEach((sg, i) => { sg.style.width = Math.round((at[i + 1] - at[i]) * 100) / 100 + '%'; sg.classList.toggle('in', i >= lo && i < hi); });
  el.querySelector('#rarv').textContent = rarityName(lo, hi);
  el.querySelectorAll('.rk').forEach(k => { const e = +k.dataset.end; k.setAttribute('aria-valuenow', e ? hi : lo); k.setAttribute('aria-valuetext', names[e ? hi - 1 : lo]); });
}
// Moves an end of the range (0: from, 1: to) to a stop of the scale. A knob pushes the other one in front of it:
// the two stay a level apart. The slider and the summary under it are changed in place. Says whether anything changed.
function setRarity(end, at) {
  const n = RARE_STOPS.length - 1, r = rareStops();
  if (end) { r[1] = Math.min(n, Math.max(1, at)); r[0] = Math.min(r[0], r[1] - 1); }
  else { r[0] = Math.max(0, Math.min(n - 1, at)); r[1] = Math.max(r[1], r[0] + 1); }
  const next = r.map(i => RARE_STOPS[i]);
  if (String(next) === String(S.setup.rare)) return false;
  S.setup.rare = next;
  rarityDraw();
  redrawFoot();
  saveDraft();
  return true;
}
// The summary of the chosen decks stays on one line: where it is too long for the screen (a narrow phone, a language
// of long words) its pieces come closer and then its letters get smaller
function fitSummary() {
  const el = root.querySelector('#dsel .stats');
  if (!el) return;
  el.style.fontSize = el.style.gap = '';
  let fs = parseFloat(getComputedStyle(el).fontSize), gap = 12;
  while (el.scrollWidth > el.clientWidth && (gap > 6 || fs > 10)) {
    if (gap > 6) el.style.gap = (gap -= 2) + 'px'; else el.style.fontSize = (fs -= 0.5) + 'px';
  }
}
function redrawFoot() {
  const foot = root.querySelector('#dfoot');
  if (!foot) return;
  foot.innerHTML = dictsFoot();
  fitSummary();
}
// the foot of the decks screen: the loading bar, the summary of the choice (topics, the oldest age, the words that
// the difficulty slider leaves in) and "next"
function dictsFoot() {
  const ids = S.setup.sel.filter(hasCell);
  const topics = new Set(ids.map(id => id.split('.')[0])).size;
  // the oldest age among the chosen decks: who the game is for (a custom dictionary has no age)
  const age = Math.max(0, ...ids.filter(id => !String(id).startsWith(MY)).map(id => +id.split('.')[1]));
  // what is chosen, piece by piece, on one line, and the way to drop it all, in one framed row
  const chosen = ids.length
    ? `<div class="dsel" id="dsel"><div class="stats"><span class="st">${emo(E.BOOKS)}${pl(topics, 'topicForms')}</span>${age ? `<span class="st ages">${emo(E.PEOPLE)}${age}+</span>` : ''}<span class="st">${emo(E.HAT)}${pl(poolSize(ids), 'wordForms')}</span></div><button class="clr" data-act="clear" aria-label="${esc(t('clear'))}" title="${esc(t('clear'))}">✕</button></div>`
    : `<div class="dsel none" id="dsel">${t('noneSelected')}</div>`;
  return `${loadBar()}${chosen}
        <button class="btn ink" data-act="go" data-v="settings" ${ids.length ? '' : 'disabled'}>${ids.length ? t('nextSettings') : t('needDict')}</button>`;
}
// A theme has arrived. The decks screen wakes its boxes up in place (a redraw would stop the scrolling under the
// finger); the settings screen is redrawn: the number of words and the start button depend on it.
let arrivedSeen = -1;
function dictsArrived() {
  const n = Dict.progress().n;
  if (n === arrivedSeen) return;
  arrivedSeen = n;
  Dict.warm();
  if (S.sheet) return; // an open sheet is redrawn when it closes
  if (S.screen === 'settings') return render();
  if (S.screen !== 'dicts' || root.dataset.screen !== 'dicts') return;
  for (const row of root.querySelectorAll('.gr.tree.wait')) {
    if (!themeHere(row.dataset.th)) continue;
    row.classList.remove('wait');
    row.querySelectorAll('button').forEach(b => { b.disabled = false; });
  }
  for (const b of root.querySelectorAll('.gr.gh button[disabled]')) {
    const themes = THEMES.themes.filter(th => th.group === b.dataset.group);
    if (themes.some(th => themeHere(th.id))) b.disabled = false;
  }
  redrawFoot();
  rarityDraw();
}
if (document.readyState === 'loading') {
  const seen = new MutationObserver(dictsArrived);
  seen.observe(document.body, { childList: true });
  document.addEventListener('DOMContentLoaded', () => { seen.disconnect(); dictsArrived(); });
}

// One row of the player list; the last empty row shows "+" instead of a number
function playerRow(n, i, total, bad, key) {
  const trailing = i === total - 1 && !n.trim();
  return `<div class="prow ${trailing ? 'add' : ''}"${key ? ` data-k="${esc(safeKey(key))}"` : ''} data-i="${i}"><i>${trailing ? '+' : i + 1}</i><input class="inp ${bad ? 'bad' : ''}" data-i="${i}" value="${esc(n)}" placeholder="${esc(t('playerN', { n: i + 1 }))}" maxlength="${LIMITS.maxName}" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="next">`
    + (trailing ? '<span class="sp"></span>' : `<button class="x" data-act="del-player" data-i="${i}" aria-label="${esc(t('removePlayer', { n: i + 1 }))}">✕</button>`) + '</div>';
}

// Ordered language list for the pickers: English, then the user's languages, a divider, then the rest
function langListHtml(mode) {
  // on top: what is selected, then English and the languages of the system; below the line: the rest
  const chosen = mode === 'ui' ? [S.ui.lang] : pinnedLangs();
  const top = [...new Set([...chosen, 'en', ...localeLangs()])].filter(id => LANG[id]);
  // the top block is fixed while the sheet is open: a language pinned now joins it the next time
  const first = (S.order && S.order.langs) || ((S.order || (S.order = {})).langs = top);
  const rest = LANGS.slice().sort((a, b) => a.en.localeCompare(b.en)).map(l => l.id).filter(id => !first.includes(id));
  const row = id => {
    const l = LANG[id], q = `${id} ${l.en} ${l.self}`.toLowerCase();
    if (mode === 'ui') {
      const on = S.ui.lang === id, ready = id in TEXT; // "in": asking for the texts of a language would unpack them
      return `<button class="lrow ${on ? 'on' : ''}" data-k="l:${id}" data-act="set-uilang" data-v="${id}" data-q="${esc(q)}" ${ready ? '' : 'disabled'}><i class="e fl">${langFlag(id)}</i><span>${esc(langLabel(id))}</span>${on ? '<b>✓</b>' : ready ? '' : `<small>${t('translating')}</small>`}</button>`;
    }
    const on = pinnedLangs().includes(id), ready = Dict.langs.includes(id);
    return `<button class="lrow chk ${on ? 'on' : ''}" data-k="l:${id}" data-act="pin-lang" data-v="${id}" data-q="${esc(q)}" ${ready ? '' : 'disabled'}><span class="box">${on ? '✓' : ''}</span><i class="e fl">${langFlag(id)}</i><span>${esc(langLabel(id))}</span><small>${ready ? pl((DICT_INDEX.counts || {})[id] || Dict.total, 'wordForms') : t('noWordsYet')}</small></button>`;
  };
  return `<div class="lsearch"><span class="e">${E.SEARCH}</span><input id="lsearch" type="search" placeholder="${esc(t('search'))}" autocomplete="off" autocorrect="off" spellcheck="false" value="${esc(S.sheet.q || '')}"></div>
    <div class="llist" id="llist" data-kl="langs">${first.map(row).join('')}<div class="ldiv" data-k="l:—">${t('otherLangs')}</div>${rest.map(row).join('')}</div>`;
}

function sheetHtml() {
  const sh = S.sheet;
  if (!sh) return '';
  let inner = '';
  if (sh.type === 'interrupt') inner = `<h3>${t('interruptTitle')}</h3>
    <button class="btn gold" data-act="pause-game">${t('pauseGame')}<small>${t('pauseGameSub')}</small></button>
    <button class="btn ghost" data-act="stop-game">${t('stopGame')}<small>${t('stopGameSub')}</small></button>
    <button class="btn ink" data-act="sheet-close">${t('backToGame')}</button>`;
  else if (sh.type === 'end') inner = `<h3>${t('confirmEnd')}</h3>
    <button class="btn ink" data-act="end-yes">${t('endYes')}</button>
    <button class="btn ghost" data-act="sheet-close">${t('backToGame')}</button>`;
  else if (sh.type === 'leave') inner = `<h3>${t('leaveQ')}</h3>
    <button class="btn ink" data-act="leave-yes">${t('toMenu')}</button>
    <button class="btn ghost" data-act="sheet-close">${t('backToGame')}</button>`;
  else if (sh.type === 'delplayer') inner = `<h3>${esc(t('deleteQ', { name: sh.name }))}</h3><p class="fnote">${t('deleteSub')}</p>
    <button class="btn red" data-act="del-player-yes">${t('deleteYes')}</button>
    <button class="btn ghost" data-act="sheet-close">${t('cancel')}</button>`;
  else if (sh.type === 'again') { // another round with the same words: one button per way to explain, the next one in the classic order lit
    const g = S.game, nextMode = MODE_ORDER[(MODE_ORDER.indexOf((g && g.mode) || 'words') + 1) % MODE_ORDER.length];
    inner = `<h3>${t('againTitle')}</h3><div class="modes">${MODE_ORDER.map(m =>
      `<button class="mode${m === nextMode ? ' sug' : ''}" data-act="replay" data-v="${m}">${emo(MODES[m].e)}<span>${t(MODES[m].name)}</span></button>`).join('')}</div>
    <button class="btn ghost" data-act="sheet-close">${t('cancel')}</button>`;
  } else if (sh.type === 'deldict') inner = `<h3>${esc(t('deleteQ', { name: sh.name }))}</h3>
    <button class="btn red" data-act="del-dict-yes">${t('deleteYes')}</button>
    <button class="btn ghost" data-act="sheet-close">${t('cancel')}</button>`;
  else if (sh.type === 'news') inner = `<h3>${t('whatsNew')}</h3>${notesHtml(sh.notes)}
    ${sh.install ? `<button class="btn gold" data-act="update">${t('updateBtn')}</button>` : ''}
    <button class="btn ${sh.install ? 'ghost' : 'ink'}" data-act="sheet-close">${t('gotItBtn')}</button>`;
  else if (sh.type === 'uilang') inner = `<h3>${t('uiLangTitle')}</h3>${langListHtml('ui')}`;
  else if (sh.type === 'wordlang') inner = `<h3>${t('wordLangTitle')}</h3><p class="fnote">${t('wordLangNote')}</p>${langListHtml('word')}<button class="btn ink" data-act="sheet-close">${t('done')}</button>`;
  const still = root.dataset.sheet === sh.type ? ' still' : ''; // already on screen: redraw without the slide-in
  return `<div class="overlay${still}" data-act="sheet-close"><div class="sheet ${sh.type === 'uilang' || sh.type === 'wordlang' ? 'tall' : ''}" data-act="noop">${inner}</div></div>`;
}
// ---------- what is new ----------
// The notes of the releases, as the build put them into the page (NOTES, from src/notes.json: the newest first,
// { v, text: { language: [lines] } }), and as the worker of a newer version hands over its own (Update). Notes that
// came from another version are checked like anything from outside.
const verCmp = (a, b) => { const x = String(a).split('.'), y = String(b).split('.'); for (let i = 0; i < 3; i++) { const d = (+x[i] || 0) - (+y[i] || 0); if (d) return d; } return 0; };
const noteLines = e => { const tx = (e && e.text) || {}, l = Array.isArray(tx[S.ui.lang]) ? tx[S.ui.lang] : tx.en; return (Array.isArray(l) ? l : []).filter(s => typeof s === 'string' && s.trim()); };
// the entries of the versions after "from" (all of them when it is not known) up to "to"
const notesFor = (list, from, to) => (Array.isArray(list) ? list : []).filter(e => e && typeof e.v === 'string' && /^\d+(\.\d+){0,2}$/.test(e.v)
  && (!from || verCmp(e.v, from) > 0) && verCmp(e.v, to) <= 0 && typeof e.text === 'object').slice(0, 5);
const notesHtml = list => `<div class="news">${list.filter(e => noteLines(e).length).map(e => `<section><h4>${esc(e.v)}</h4><ul>${noteLines(e).map(s => `<li>${esc(s)}</li>`).join('')}</ul></section>`).join('')}</div>`;
// The game has been updated since this phone saw it last (by the button or by itself): what is new is offered once.
// A phone that has never played has nothing to be told.
function newsAtStart(played) {
  const seen = Store.get('ver', null), cur = BUILD.version;
  if (seen === cur) return;
  const list = seen || played ? notesFor(NOTES, seen, cur).filter(e => noteLines(e).length) : [];
  if (list.length) S.news = { v: cur, notes: list, shown: false }; else Store.set('ver', cur);
}
function newsSeen() {
  if (!S.news) return;
  S.news = null;
  Store.set('ver', BUILD.version);
}

function filterLangs(q) {
  const list = document.getElementById('llist');
  if (!list) return;
  q = (q || '').trim().toLowerCase();
  list.querySelectorAll('.lrow').forEach(el => { el.hidden = !!q && !el.dataset.q.includes(q); });
  const div = list.querySelector('.ldiv');
  if (div) div.hidden = !!q;
}

// ---------- rendering ----------
const root = document.getElementById('app');

// ---------- animated lists: the DOM part of flip.js ----------
// Before a screen is redrawn, Flip.take() notes where every keyed item (data-k) is; after it, Flip.play() slides
// the items that stayed from their old places, fades new ones in, and fades the removed ones out where they were
// (the removed element itself is put back for a moment into the same list, data-kl, so it keeps its look).
// Off with "reduce motion", without the Web Animations API, and for big changes.
const EASE = 'cubic-bezier(.2,.8,.2,1)';
const Flip = {
  on() {
    try { return typeof Element.prototype.animate === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  },
  where(el) { const r = el.getBoundingClientRect(); return r.width || r.height ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; },
  take() {
    if (!this.on()) return null;
    const m = new Map();
    for (const el of root.querySelectorAll('[data-k]')) {
      const p = this.where(el), list = el.closest('[data-kl]');
      if (p && list) m.set(list.dataset.kl + '|' + el.dataset.k, Object.assign(p, { el, list: list.dataset.kl }));
    }
    return m.size ? m : null;
  },
  play(before) {
    const after = new Map();
    for (const el of root.querySelectorAll('[data-k]')) {
      const p = this.where(el), list = el.closest('[data-kl]');
      if (p && list) after.set(list.dataset.kl + '|' + el.dataset.k, Object.assign(p, { el }));
    }
    // a list that appears or disappears as a whole is part of a screen change, not an edit of the list
    const lists = new Set([...after.keys()].map(k => k.split('|')[0]));
    for (const k of [...before.keys()]) if (!lists.has(k.split('|')[0])) before.delete(k);
    const listsBefore = new Set([...before.keys()].map(k => k.split('|')[0]));
    for (const k of [...after.keys()]) if (!listsBefore.has(k.split('|')[0])) after.delete(k);
    const plan = planFlip(before, after);
    if (plan.enter.length + plan.exit.length + plan.move.length > 80) return;
    for (const { k, dx, dy } of plan.move) after.get(k).el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 260, easing: EASE });
    for (const k of plan.enter) this.appear(after.get(k).el, plan.exit.length ? 90 : 0);
    for (const k of plan.exit) this.leave(before.get(k));
  },
  appear(el, delay) {
    if (this.on()) el.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: delay || 0, easing: EASE, fill: 'backwards' });
  },
  leave(b) {
    const host = root.querySelector(`[data-kl="${b.list}"]`), el = b.el;
    if (!host || el.isConnected) return;
    el.removeAttribute('data-k');
    el.classList.add('flip-out'); // (not "ghost": that is a button style)
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
    for (const n of [el, ...el.querySelectorAll('[id],[data-act]')]) { n.removeAttribute('id'); n.removeAttribute('data-act'); }
    const h = host.getBoundingClientRect();
    Object.assign(el.style, {
      position: 'absolute', margin: '0', boxSizing: 'border-box', pointerEvents: 'none', zIndex: '2',
      left: (b.x - h.left - host.clientLeft + host.scrollLeft) + 'px', top: (b.y - h.top - host.clientTop + host.scrollTop) + 'px',
      width: b.w + 'px', height: b.h + 'px',
    });
    host.appendChild(el);
    const from = el.style.transform && el.style.transform !== 'none' ? el.style.transform + ' ' : '';
    const done = () => el.remove();
    const a = el.animate([{ opacity: 1 }, { opacity: 0, transform: from + 'scale(.9)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = done; a.oncancel = done;
    setTimeout(done, 700); // whatever happens to the animation, the ghost goes away
  },
};
const GAME_SCREENS = new Set(['handoff', 'turn', 'summary']);

function render() {
  const fn = SCREENS[S.screen] || SCREENS.start;
  const same = root.dataset.screen === S.screen;
  const prevBody = root.querySelector('.body'), prevScr = root.querySelector('.scr'), prevList = root.querySelector('#llist');
  const keepBody = same && prevBody ? prevBody.scrollTop : 0, keepScr = same && prevScr ? prevScr.scrollTop : 0, keepList = prevList ? prevList.scrollTop : 0;
  const L = LANG[S.ui.lang];
  document.documentElement.lang = S.ui.lang;
  document.documentElement.dir = L && L.rtl ? 'rtl' : 'ltr';
  const flip = same ? Flip.take() : null; // where list items were, to animate their moves
  const html = fn() + sheetHtml();
  root.innerHTML = html;
  root.dataset.screen = S.screen;
  root.dataset.sheet = S.sheet ? S.sheet.type : '';
  saveDraft();
  saveView();
  const body = root.querySelector('.body'), scr = root.querySelector('.scr'), list = root.querySelector('#llist'), sscroll = root.querySelector('#sscroll');
  if (body && keepBody) body.scrollTop = keepBody;
  if (scr && keepScr) scr.scrollTop = keepScr; // phones held sideways scroll the whole screen
  if (list) { list.scrollTop = keepList; filterLangs(S.sheet && S.sheet.q); }
  if (sscroll) sscroll.classList.toggle('more', sscroll.scrollTop + sscroll.clientHeight < sscroll.scrollHeight - 4);
  const rnd = S.renamingDict && S.renamingDict.focus && root.querySelector('#rnd');
  if (rnd) { S.renamingDict.focus = false; rnd.focus(); rnd.select(); }
  const rn = S.renaming && root.querySelector('#rn');
  if (rn && S.renaming.focus) { S.renaming.focus = false; rn.focus(); rn.setSelectionRange(rn.value.length, rn.value.length); }
  fitWords();
  fitSummary();
  rarityDraw();
  if (flip) Flip.play(flip);
  Confetti.sync(S.screen === 'results' && !S.sheet);
  hintSwipe();
  Wake.sync(GAME_SCREENS.has(S.screen));
  Snd.keep(S.ui.sound && turnTicking());
  // keep the browser bar the colour of the screen (dark handoff and pause, orange and red phases)
  const tc = document.querySelector('meta[name=theme-color]');
  if (tc && scr) tc.content = getComputedStyle(scr).backgroundColor;
  schedule();
  Dict.warm(); // the card languages may have changed, or a theme has arrived
}

function go(screen) {
  if (screen !== 'start') { S.undo = null; if (!S.demo) newsSeen(); }
  S.order = {};
  S.chartN = null;
  S.renamingDict = null;
  S.renaming = null;
  S.backupMsg = false;
  S.backupErr = false;
  if (screen !== 'handoff') S.skipUndo = null;
  S.screen = screen;
  S.sheet = null;
  S.custom = {};
  if (screen !== 'start') Guard.arm();
  render();
  S.inputAt = performance.now() + 450; // a tap that lands on a freshly shown screen belongs to the previous one (double tap)
}
function openSheet(sheet) { S.sheet = sheet; if (S.order) delete S.order.langs; render(); Guard.arm(); }
// "The chosen first" is decided when a screen or sheet opens and kept while it stays open: a tap never moves the
// item under the finger (the next tap would hit another one); new items join at the end
function stableOrder(name, list) {
  const o = S.order || (S.order = {});
  if (!o[name]) return (o[name] = list.slice());
  const kept = o[name].filter(x => list.includes(x));
  return (o[name] = kept.concat(list.filter(x => !kept.includes(x))));
}

// The word is sized as large as possible while still fitting entirely in its part of the card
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
  // on a card with several languages all words get the same size — the smallest one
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
    // the on-screen keyboard changes only the height: keep the scale while text is being typed
    const typing = document.activeElement && document.activeElement.tagName === 'INPUT';
    if (!(typing && window.innerWidth === lastW)) applyScale();
    lastW = window.innerWidth;
    fitWords(); fitSummary();
    const sscroll = root.querySelector('#sscroll');
    if (sscroll) sscroll.classList.toggle('more', sscroll.scrollTop + sscroll.clientHeight < sscroll.scrollHeight - 4);
  }, 80);
});
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitWords(); fitSummary(); });

// ---------- turn timer ----------
const hurryMs = g => Math.min(5000, mainMs(g) / 3);
function phaseKey(g, ph) { return ph.phase === 'main' && ph.left <= hurryMs(g) ? 'main-h' : ph.phase; }
let timer = 0, tickSec = '';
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
  if (ph.phase === 'main' || ph.phase === 'extra') { // the last seconds of both parts tick (the extra ones lower)
    const s = Math.ceil(ph.left / 1000), k = ph.phase + s;
    if (s >= 1 && s <= TICKS && k !== tickSec) { tickSec = k; Snd.tick(ph.phase === 'extra'); }
  }
  timer = setTimeout(loop, 100);
}

// ---------- phone "back" button ----------
const Guard = {
  armed: !!(window.history && history.state && history.state.hat),
  arm() { if (this.armed) return; try { history.pushState({ hat: 1 }, ''); this.armed = true; } catch (e) { } },
};
window.addEventListener('popstate', () => {
  Guard.armed = false;
  if (S.sheet) { S.sheet = null; render(); Guard.arm(); return; } // "back" closes a sheet
  const g = S.game;
  if (S.screen === 'turn' && g && g.turn && !g.turn.done && !g.turn.paused && pause(g, Date.now())) { S.autoPause = 'back'; Snd.pause(); saveGame(); render(); }
  else if (S.screen === 'handoff') { ACTIONS['back-setup'](); return; }
  else if (GAME_SCREENS.has(S.screen)) { S.sheet = { type: 'interrupt' }; render(); }
  else if (S.screen === 'ratings') { go(S.ratingsFrom || 'start'); return; }
  else if (S.screen === 'players' || S.screen === 'rules' || S.screen === 'results') { go('start'); return; }
  else if (S.screen === 'history') { go('results'); return; }
  else if (S.screen === 'dicts') { go('players'); return; }
  else if (S.screen === 'settings') { go('dicts'); return; }
  else { history.back(); return; } // home screen: drop our extra entry so "back" really leaves at once
  Guard.arm();
});

// ---------- the same screen comes back after a reload ----------
// Game screens reopen their saved game (a running turn is paused: time does not run while the page is closed),
// results and history reopen the last finished game, setup screens the remembered draft
const VIEW_SCREENS = new Set(['players', 'dicts', 'settings', 'handoff', 'turn', 'summary', 'results', 'history', 'ratings', 'rules']);
function saveView() {
  if (!S.demo) Store.set('view', { screen: S.screen, game: S.game ? S.game.id : null, from: S.ratingsFrom || null });
}
function finishedGame(id) {
  const g = Store.get('finished', null);
  return validGame(g) && g.over && String(g.id) === String(id) ? g : null;
}
function restoreView() {
  const v = Store.get('view', null);
  if (!v || !VIEW_SCREENS.has(v.screen)) return false;
  if (GAME_SCREENS.has(v.screen)) {
    const g = listGames().find(x => String(x.id) === String(v.game));
    if (!g) return false;
    ACTIONS.continue({ id: g.id }); // pauses a running turn and opens the screen the game is at
    return true;
  }
  if (v.screen === 'results' || v.screen === 'history' || (v.screen === 'ratings' && v.from === 'results')) {
    const g = finishedGame(v.game);
    if (!g) { if (v.screen !== 'ratings') return false; } else S.game = g;
    S.ratingsFrom = g ? v.from : 'start';
  }
  go(v.screen);
  return true;
}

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
const rtl = () => document.documentElement.dir === 'rtl';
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
  const back = rtl() ? -dx : dx; // the delete gesture goes towards the end of the line: left, or right in RTL
  Swipe.dx = back < 0 ? back : back * 0.2; // a little resistance the other way
  Swipe.el.style.transform = `translateX(${rtl() ? -Swipe.dx : Swipe.dx}px)`;
});
function endSwipe(e, cancel) {
  if (!Swipe.el || e.pointerId !== Swipe.id) return;
  const { el, wrap, dx, mode, t0 } = Swipe;
  Swipe.el = null;
  if (mode !== 'h') return;
  Swipe.mute = Date.now() + 400; // the click that follows a drag is not a tap
  const w = el.offsetWidth, speed = dx / Math.max(1, e.timeStamp - t0); // dx is already in reading direction
  const remove = !cancel && (-dx > w * 0.35 || (-dx > 40 && speed < -0.8));
  el.style.transition = 'transform .18s ease-out';
  if (remove) {
    el.style.transform = `translateX(${(rtl() ? 1 : -1) * (w + 24)}px)`;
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
  const filled = filledNames(st.names);
  const names = normalizedNames(st.names);
  if (dupIndexes(names).size || filled.length < LIMITS.minPlayers) { go('players'); return; } // one player is not a game
  if (decksOnTheWay(st.sel)) { render(); return; } // the chosen dictionaries are still loading
  const picked = pool(st.sel, st.wordLangs, st.rare).map(p => Object.assign({}, p, {
    f: p.own ? p.own.toLocaleLowerCase() : st.wordLangs.map(l => Dict.text(l, p.i).toLocaleLowerCase()).join('\0'),
  }));
  if (!picked.length) { go('dicts'); return; }
  const recent = Store.get('recent', []);
  const chosen = pickWords(picked, Math.min(st.words, picked.length), Array.isArray(recent) ? recent : [], RNG);
  if (!S.demo) Store.set('recent', rememberWords(Array.isArray(recent) ? recent : [], chosen));
  const langs = [...new Set(['ru', 'en', ...st.wordLangs])];
  const words = chosen.map(p => (p.own ? { k: p.k, c: p.c, t: { '*': p.own } } // a custom word: one language, as written
    : { k: p.k, c: p.c, t: Object.fromEntries(langs.map(l => [l, Dict.text(l, p.i)])) })); // c: the deck (theme.age) the word came from
  S.game = newGame({ names, words, explainSec: st.explain, extraSec: st.extra, wordLangs: st.wordLangs.slice(), seed: newSeed(), skips: st.skips });
  S.game.players.forEach((p, i) => { if (i >= filled.length) p.anon = true; }); // default "Player N" names are not rated
  S.game.id = S.game.seed;
  S.game.setup = { names: filled, sel: st.sel.slice(), wordLangs: st.wordLangs.slice(), words: st.words, explain: st.explain, extra: st.extra, skips: st.skips, rare: st.rare.slice() };
  rememberSetup(S.game.setup);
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
  recordStats(S.game);
  saveGame(); // removes the finished game from the saves
  if (!S.demo) Store.set('finished', S.game); // …but its results and history survive a reload
  Snd.win();
  go('results');
}
function setValue(key, v) {
  const [lo, hi] = RANGE[key];
  S.setup[key] = Math.min(hi, Math.max(lo, v));
}
// A new name for a player, everywhere: statistics, remembered names, setups, the draft, unfinished and finished games
function renameError(from, to) {
  const k = statKey(to);
  if (!to.trim()) return t('nameEmpty');
  if (k === statKey(from)) return '';
  const stats = currentStats();
  const taken = (stats && stats.players && stats.players[k]) || nameMemory().some(n => statKey(n) === k);
  return taken ? t('nameTaken') : '';
}
function renameEverywhere(from, to) {
  const k = statKey(from), ren = list => (Array.isArray(list) ? renameInList(list, from, to) : list);
  const inGame = g => {
    if (!g) return g;
    for (const p of g.players || []) if (statKey(p.name) === k) p.name = to;
    if (g.setup) g.setup.names = ren(g.setup.names);
    for (const m of g.moves || []) if (statKey(m.name) === k) m.name = to;
    return g;
  };
  writeLog(readLog().concat({ t: 'rename', v: LOG_V, at: nowIso(), from, to }));
  chartKey(from, to);
  if (S.demo) S.demo.names = ren(S.demo.names);
  else {
    Store.set('names', ren(nameMemory()));
    putSetups(listSetups().map(x => { const n = Object.assign({}, x, { names: ren(x.names) }); n.id = setupSig(n); return n; }));
    const draft = Store.get('draft', null);
    if (draft && Array.isArray(draft.names)) Store.set('draft', Object.assign(draft, { names: ren(draft.names) }));
    putGames(listGames().map(inGame));
    const fin = Store.get('finished', null);
    if (fin && Array.isArray(fin.players)) Store.set('finished', inGame(fin));
  }
  if (S.setup) S.setup.names = ren(S.setup.names);
  inGame(S.game);
}
function finishRename() {
  const r = S.renaming;
  if (!r) return;
  const to = r.value.trim().slice(0, LIMITS.maxName), err = renameError(r.from, to);
  if (err) { r.err = err; r.focus = true; return render(); }
  if (to !== r.from) renameEverywhere(r.from, to);
  S.renaming = null;
  render();
}

// Who is hidden on the chart is kept by name: follow a rename, forget a deleted person
function chartKey(from, to) {
  const st = chartState(), k = statKey(from);
  if (!st.off.includes(k)) return;
  S.ui.chart = Object.assign(st, { off: st.off.filter(x => x !== k).concat(to ? [statKey(to)] : []) });
  Store.set('ui', S.ui);
}
// Deleting a person deletes their analytics too: their name is erased from the whole log (see forgetInLog)
function putCustom(list) { if (S.demo) S.demo.custom = list; else Store.set('custom', list); poolCache = { key: '', size: 0 }; }
function finishDictRename() {
  const r = S.renamingDict;
  if (!r) return;
  const name = r.value.trim().slice(0, 40);
  if (name) putCustom(customDicts().map(d => (d.id === r.id ? Object.assign({}, d, { name }) : d)));
  S.renamingDict = null;
  render();
}
// A text file becomes a custom dictionary named after the file; it is chosen right away
async function loadDictFile(file) {
  let text = '';
  try { text = await file.text(); } catch (e) { text = ''; }
  const words = wordsOfText(text);
  if (!words.length) { S.custErr = true; return render(); }
  const id = Date.now().toString(36), name = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'dictionary';
  putCustom(customDicts().concat({ id, name, words }));
  S.setup.sel = S.setup.sel.concat(MY + id);
  S.custErr = false;
  render();
}
async function loadBackupFile(file) {
  let parsed = null;
  try { parsed = JSON.parse(await file.text()); } catch (e) { parsed = null; }
  const merged = mergeBackup({ log: readLog(), names: nameMemory(), custom: customDicts() }, parsed);
  if (!merged) { S.backupMsg = true; S.backupErr = true; return render(); }
  writeLog(merged.log);
  if (S.demo) S.demo.names = merged.names; else Store.set('names', merged.names);
  putCustom(merged.custom);
  S.backupMsg = true;
  S.backupErr = false;
  render();
}
function downloadBackup() {
  const data = makeBackup({ log: readLog(), names: nameMemory(), custom: customDicts(), version: typeof BUILD !== 'undefined' ? BUILD.version : '', at: nowIso() });
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url;
  a.download = `pickit-backup-${nowIso().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
root.addEventListener('change', e => {
  if (e.target.id === 'dictfile' && e.target.files && e.target.files[0]) loadDictFile(e.target.files[0]);
  else if (e.target.id === 'backupfile' && e.target.files && e.target.files[0]) loadBackupFile(e.target.files[0]);
});

function forgetPlayerEverywhere(name) {
  const k = statKey(name);
  writeLog(forgetInLog(readLog(), name, GONE + ':' + Date.now() + ':' + k));
  chartKey(name, null);
  const dropMoves = g => {
    if (!g || !Array.isArray(g.moves)) return g;
    const now = new Map(playerTable(currentStats()).map((p, i) => [statKey(p.name), i + 1]));
    g.moves = g.moves.filter(m => statKey(m.name) !== k && now.has(statKey(m.name)))
      .map(m => Object.assign({}, m, { place: now.get(statKey(m.name)) }));
    return g;
  };
  dropMoves(S.game);
  if (S.demo) S.demo.names = forgetName(S.demo.names, name);
  else {
    Store.set('names', forgetName(nameMemory(), name));
    const fin = Store.get('finished', null);
    if (fin) Store.set('finished', dropMoves(fin));
  }
}

const ACTIONS = {
  sound: () => { S.ui.sound = !S.ui.sound; Store.set('ui', S.ui); render(); if (S.ui.sound) { Snd.unlock(); Snd.tick(); } },
  'open-uilang': () => openSheet({ type: 'uilang', q: '' }),
  'set-uilang': d => { S.ui.lang = d.v; Store.set('ui', S.ui); S.sheet = null; render(); },
  'open-wordlang': () => openSheet({ type: 'wordlang', q: '' }),
  'pin-lang': d => {
    let pins = pinnedLangs();
    pins = pins.includes(d.v) ? pins.filter(l => l !== d.v) : pins.concat(d.v);
    if (!pins.length) return;
    S.ui.pinned = pins;
    Store.set('ui', S.ui);
    if (S.setup) {
      // an unpinned language is no longer selected; a newly pinned one is selected while there is room
      if (!pins.includes(d.v)) S.setup.wordLangs = S.setup.wordLangs.filter(l => l !== d.v);
      else if (S.setup.wordLangs.length < MAX_WORD_LANGS && !S.setup.wordLangs.includes(d.v)) S.setup.wordLangs.push(d.v);
      if (!S.setup.wordLangs.length) S.setup.wordLangs = [pins[0]];
    }
    render();
  },
  'sheet-close': () => { S.sheet = null; render(); },
  // leaving a paused turn for the main menu asks first: the link sits right under the buttons of the turn
  'ask-leave': () => openSheet({ type: 'leave' }),
  'leave-yes': () => { S.sheet = null; saveGame(); go('start'); },
  go: d => go(d.v),
  new: () => { S.setup = freshSetup(); go('players'); },
  // "Play again": the same setup, prefilled, to adjust and start. From the results screen it is the setup
  // of the game that just ended (older saves without it: a setup with the same players, else rebuilt from the game)
  repeat: d => {
    const g = S.game;
    let src = d.id ? listSetups().find(s => String(s.id) === String(d.id)) : null;
    if (!d.id && g) {
      const names = g.players.map(p => p.name).join('\n');
      src = g.setup || listSetups().find(s => normalizedNames(s.names).join('\n') === names) || setupOfGame(g);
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
  update: () => Update.apply(),
  'whats-new': () => {
    const up = S.update, n = up || S.news;
    if (!n) return;
    openSheet({ type: 'news', notes: n.notes, install: !!up });
    if (!up && !S.demo) newsSeen();
  },
  rename: d => { S.renaming = { from: d.n, value: d.n, err: '', focus: true }; render(); },
  'rename-ok': () => finishRename(),
  'rename-cancel': () => { S.renaming = null; render(); },
  'chart-mode': d => { S.ui.chart = Object.assign(chartState(), { mode: d.v === 'gu' ? 'gu' : 'ex' }); Store.set('ui', S.ui); render(); },
  'chart-person': d => {
    const st = chartState(), off = new Set(st.off);
    off.has(d.k) ? off.delete(d.k) : off.add(d.k);
    S.ui.chart = Object.assign(st, { off: [...off] });
    Store.set('ui', S.ui);
    render();
  },
  // the ratings open from the home screen or from the results of a game, and "back" returns there
  // another round with the same words, explained another way
  again: () => { if (S.game && S.game.over) openSheet({ type: 'again' }); },
  replay: d => {
    const prev = S.game;
    if (!prev || !prev.over || !MODES[d.v]) return;
    const g = replayGame(prev, d.v, newSeed());
    g.id = g.seed;
    g.setup = prev.setup;
    g.prevId = prev.id;
    S.prevGame = prev;
    S.sheet = null;
    S.game = g;
    saveGame();
    go('handoff');
  },
  'open-ratings': () => { S.ratingsFrom = S.screen === 'results' ? 'results' : 'start'; go('ratings'); },
  'export-backup': () => downloadBackup(),
  'import-backup': () => { S.backupMsg = false; const f = document.getElementById('backupfile'); if (f) f.click(); },
  tag: d => { S.setup.names = withTrailingRow(toggleName(S.setup.names, d.n)); render(); },
  'ask-del-player': d => openSheet({ type: 'delplayer', name: d.n }),
  'del-player-yes': () => { const n = S.sheet && S.sheet.name; S.sheet = null; if (n) forgetPlayerEverywhere(n); render(); },
  'del-player': d => { S.setup.names.splice(+d.i, 1); S.setup.names = withTrailingRow(S.setup.names); render(); },
  'to-dicts': () => {
    if (dupIndexes(S.setup.names).size || filledNames(S.setup.names).length < LIMITS.minPlayers) return render();
    S.setup.names = S.setup.names.map(n => n.trim().slice(0, LIMITS.maxName));
    if (!S.demo) Store.set('names', rememberNames(nameMemory(), S.setup.names));
    go('dicts');
  },
  cell: d => { if (!String(d.id).startsWith(MY) && !Dict.ready(d.id)) return; const s = new Set(S.setup.sel); s.has(d.id) ? s.delete(d.id) : s.add(d.id); S.setup.sel = [...s]; render(); },
  row: d => toggleMany(AGES.map(a => d.theme + '.' + a)),
  col: d => toggleMany(THEMES.themes.map(th => th.id + '.' + d.age)),
  gcol: d => toggleMany(THEMES.themes.filter(th => th.group === d.group).map(th => th.id + '.' + d.age)),
  group: d => toggleMany(THEMES.themes.filter(th => th.group === d.group).flatMap(th => AGES.map(a => th.id + '.' + a))),
  clear: () => { S.setup.sel = []; render(); },
  wlang: d => {
    const cur = S.setup.wordLangs;
    if (cur.includes(d.v)) { if (cur.length > 1) S.setup.wordLangs = cur.filter(l => l !== d.v); }
    else if (cur.length < MAX_WORD_LANGS) S.setup.wordLangs = cur.concat(d.v);
    render();
  },
  set: d => { setValue(d.k, +d.v); S.custom[d.k] = false; render(); },
  custom: d => { S.custom[d.k] = !S.custom[d.k]; render(); },
  step: d => { const k = d.k; setValue(k, S.setup[k] + (+d.d) * RANGE[k][2]); render(); },
  'start-game': () => startGame(),
  // Back from the phone handoff to the settings: free before the first turn, otherwise pause or stop
  'back-setup': () => {
    const g = S.game;
    if (!g) return go('settings');
    if (!g.history.length && g.t === 0 && !g.turn && g.round > 1) { // another round not begun: back to the results
      dropGame(g);
      const prev = S.prevGame || finishedGame(g.prevId);
      if (prev) { S.game = prev; return go('results'); }
    }
    if (!g.history.length && g.t === 0 && !g.turn) {
      dropGame(g);
      S.setup = normalizeSetup(setupOfGame(g));
      S.game = null;
      return go('settings');
    }
    openSheet({ type: 'interrupt' });
  },
  'pause-game': () => {
    const g = S.game;
    if (g && g.turn && !g.turn.done) pause(g, Date.now());
    saveGame();
    S.setup = normalizeSetup(setupOfGame(g));
    S.game = null;
    go('settings');
  },
  'stop-game': () => { S.sheet = null; endGame(S.game, Date.now()); finishGame(); },
  'start-turn': () => {
    const g = S.game;
    if (!g || g.turn || g.over) return resumeGame();
    if (!startTurn(g, Date.now(), RNG)) return resumeGame();
    tickSec = '';
    S.popWord = null;
    Snd.start();
    saveGame();
    go('turn');
  },
  'skip-turn': () => {
    const g = S.game, name = g.players[pairFor(g, g.t).e].name;
    if (!skipTurn(g)) return;
    Snd.skip();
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
  noop: () => { },
  'end-game': () => openSheet({ type: 'end' }),
  'end-yes': () => { S.sheet = null; endGame(S.game, Date.now()); finishGame(); },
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
  answer: d => { if (answer(S.game, d.v === '1', Date.now())) { d.v === '1' ? Snd.guessed() : Snd.miss(); saveGame(); go('summary'); } },
  // skip the word (when the game allows it): back to the hat, a point off the explainer
  skipword: () => {
    const res = skipWord(S.game, Date.now(), RNG);
    if (res === 'ignored') return;
    Snd.skip();
    vib(15);
    saveGame();
    if (res === 'ended') return go('summary');
    render();
    const card = document.getElementById('card');
    if (card) { const p = document.createElement('div'); p.className = 'plus minus'; p.textContent = '−1'; card.appendChild(p); setTimeout(() => p.remove(), 800); }
  },
  skips: () => { S.setup.skips = !S.setup.skips; render(); },
  'upload-dict': () => { S.custErr = false; const f = document.getElementById('dictfile'); if (f) f.click(); },
  'rename-dict': d => { const c = customOf(MY + d.id); if (c) { S.renamingDict = { id: c.id, value: c.name, focus: true }; render(); } },
  'rename-dict-ok': () => finishDictRename(),
  'rename-dict-cancel': () => { S.renamingDict = null; render(); },
  'ask-del-dict': d => { const c = customOf(MY + d.id); if (c) openSheet({ type: 'deldict', id: c.id, name: c.name }); },
  'del-dict-yes': () => {
    const id = S.sheet && S.sheet.id;
    S.sheet = null;
    if (id) { putCustom(customDicts().filter(d => d.id !== id)); S.setup.sel = S.setup.sel.filter(x => x !== MY + id); }
    render();
  },
  pause: () => { if (pause(S.game, Date.now())) { S.autoPause = ''; Snd.pause(); saveGame(); render(); } },
  resume: () => { if (resume(S.game, Date.now())) { S.autoPause = ''; tickSec = ''; Snd.go(); saveGame(); render(); } },
  'end-turn': () => { if (endTurnEarly(S.game, Date.now())) { Snd.over(); saveGame(); go('summary'); } },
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
  const avail = ids.filter(id => hasCell(id) && (String(id).startsWith(MY) || Dict.ready(id))); // what has arrived
  const s = new Set(S.setup.sel);
  const allOn = avail.every(id => s.has(id));
  avail.forEach(id => (allOn ? s.delete(id) : s.add(id)));
  S.setup.sel = [...s];
  render();
}

// ---------- the difficulty slider: a finger anywhere on the track takes the nearer knob ----------
// The knob goes with the finger, and the places where segments meet are notches that can be felt: the knob rests on
// a notch while the finger moves on a little (RARE_HOLD percent of the track to each side), then catches up. Landing
// on a notch changes the range and ticks; a knob that is let go between two notches goes to the nearer one.
const RARE_HOLD = 3;
let rarDrag = null; // { end, id, q }: the knob that is being moved, the pointer that moves it, where the knob is
// the place of the track under the finger, in percent, and the stop nearest to a place
function rarityAt(track, x) {
  const b = track.getBoundingClientRect(), p = Math.min(1, Math.max(0, (x - b.left) / Math.max(1, b.width)));
  return (rtl() ? 1 - p : p) * 100;
}
const rarityStop = v => (rarAt || rarePlaces()).reduce((best, x, i, at) => (Math.abs(x - v) < Math.abs(at[best] - v) ? i : best), 0);
// where the knob is when the finger is at v: { q: the place, stop: the stop it rests on, or −1 between two }
function rarityPull(v, at) {
  let i = 0;
  while (i < at.length - 2 && v > at[i + 1]) i++;
  const a = at[i], b = at[i + 1], hold = Math.min(RARE_HOLD, (b - a) / 3);
  if (v <= a + hold) return { q: a, stop: i };
  if (v >= b - hold) return { q: b, stop: i + 1 };
  return { q: a + (b - a) * (v - a - hold) / (b - a - 2 * hold), stop: -1 };
}
// A short tick under the finger. Where the browser may run the vibration motor, it does; iOS Safari may not, but
// since iOS 18 its switch (a checkbox with the attribute "switch") ticks when it is toggled, also through its label:
// a hidden one is toggled and thrown away. Elsewhere nothing happens.
function tick() {
  try {
    if (navigator.vibrate) { navigator.vibrate(10); return; }
    if (!window.matchMedia || !matchMedia('(pointer: coarse)').matches) return;
    const label = document.createElement('label'), box = document.createElement('input');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    box.type = 'checkbox';
    box.setAttribute('switch', '');
    label.appendChild(box);
    document.head.appendChild(label);
    label.click();
    document.head.removeChild(label);
  } catch (e) { }
}
// the knob that is held follows the finger at x
function rarityFollow(track, x) {
  const d = rarDrag, at = rarAt || rarePlaces(), n = at.length - 1;
  const v = Math.min(d.end ? 100 : at[n - 1], Math.max(d.end ? at[1] : 0, rarityAt(track, x))); // the two stay a level apart
  const { q, stop } = rarityPull(v, at);
  if (stop >= 0 && setRarity(d.end, stop)) tick();
  d.q = q;
  root.querySelector('#rar').style.setProperty(d.end ? '--hi' : '--lo', q);
}
root.addEventListener('pointerdown', e => {
  const track = e.target.closest('#rart');
  if (!track || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const v = rarityAt(track, e.clientX), at = rarAt || rarePlaces(), [lo, hi] = rareStops();
  rarDrag = { end: Math.abs(v - at[lo]) < Math.abs(v - at[hi]) ? 0 : 1, id: e.pointerId, q: v };
  try { track.setPointerCapture(e.pointerId); } catch (err) { }
  track.classList.add('drag');
  rarityFollow(track, e.clientX);
});
root.addEventListener('pointermove', e => {
  if (!rarDrag || e.pointerId !== rarDrag.id) return;
  const track = root.querySelector('#rart');
  if (!track) return;
  track.classList.add('live' + rarDrag.end); // from here on the knob is under the finger: it moves at once
  rarityFollow(track, e.clientX);
});
['pointerup', 'pointercancel'].forEach(ev => root.addEventListener(ev, e => {
  if (!rarDrag || e.pointerId !== rarDrag.id) return;
  const d = rarDrag, track = root.querySelector('#rart');
  rarDrag = null;
  if (track) track.classList.remove('drag', 'live0', 'live1');
  if (setRarity(d.end, rarityStop(d.q))) tick();
  rarityDraw(); // the knob goes to its stop
}));
root.addEventListener('keydown', e => {
  const k = e.target.closest && e.target.closest('.rk');
  if (!k) return;
  const end = +k.dataset.end, fwd = rtl() ? 'ArrowLeft' : 'ArrowRight', back = rtl() ? 'ArrowRight' : 'ArrowLeft';
  const d = e.key === fwd || e.key === 'ArrowUp' ? 1 : e.key === back || e.key === 'ArrowDown' ? -1 : 0;
  if (!d && e.key !== 'Home' && e.key !== 'End') return;
  e.preventDefault();
  setRarity(end, d ? rareStops()[end] + d : e.key === 'Home' ? 0 : RARE_STOPS.length - 1);
});

// ---------- events ----------
const PRESSABLE = '.clr,.btn,.ic,.chip,.mode,.ptag,.bx,.th,.agecol,.row,.x,.link,.ntag .tx,.ntag .xx,.del,.toast button,.lrow';
let pressed = null;
root.addEventListener('pointerdown', e => {
  const el = e.target.closest(PRESSABLE);
  if (!el || el.disabled || performance.now() < S.inputAt) return;
  el.classList.add('pressed');
  pressed = el;
}, { passive: true });
const unpress = () => { if (pressed) { const el = pressed; pressed = null; setTimeout(() => el.classList.remove('pressed'), 110); } };
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => root.addEventListener(ev, unpress, { passive: true }));
// A screen that fits stands still. Where nothing under the finger has anything to scroll, a phone drags the whole
// page instead: it stretches and bounces back (iOS) or is pulled down to reload (Android). CSS can forbid that only
// for a box that does scroll ("overscroll-behavior" is ignored on a box whose content fits, WebKit bug 243452), so
// a move with nothing to scroll is cancelled here. A list longer than its box scrolls, and bounces, as it did.
// While a name is being typed the page is left alone: the phone moves it to keep the field above the keyboard.
function scrollsUnder(el) {
  for (; el && el !== document.documentElement; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  }
  return false;
}
let still = false;
// A press on a screen that stands still is recognized here, the way a button of iOS does it (press.js): a finger
// that went down on a control lights it and is followed; the light goes out when the finger leaves the control and
// comes back when it returns; a finger that comes up on the control has pressed it, one that comes up off it has
// not, however far it travelled in between.
// The browser cannot be left to tell of it with its "click", because the moves of the finger are cancelled there
// (below). A thumb rolls a pixel or two while it presses; iOS Safari sends a "touchmove" for every such pixel, and
// after a cancelled one it sends no "click" at all: the button went down under the finger and nothing happened.
// (Chrome keeps the small moves of a tap to itself, and sends no "click" after a longer slide.) Nor does a "click"
// come on an iPhone when the screen was drawn again under the finger (the clock went into its last seconds): the
// button under the finger is a new one, and the "click" belongs to the one the finger landed on. That press goes
// to the control drawn in its place, if it is the same control.
// A finger that did not move at all leaves the press to the "click" of the browser, as it always was; and a "click"
// that still follows a press taken here is not a second press. A list that scrolls is not touched: there the browser
// decides between a tap and a scroll, as a list of the phone does.
const actKey = el => JSON.stringify(Object.entries(el.dataset).sort());
let tap = null;     // { el, key, lit, press, moved }: the control the finger went down on, and its press (press.js)
let tapTaken = 0;   // until this moment a "click" belongs to a press that has been taken already
// The light of the control under the finger: the class "pressed" that "pointerdown" gave it (to "lit": nothing if
// the touch came too soon after a new screen), and ":active" of the browser, which "off" switches off
function tapLight(on) {
  if (!tap) return;
  tap.el.classList.toggle('off', !on);
  if (tap.lit) tap.lit.classList.toggle('pressed', on);
}
function tapDrop() {
  if (!tap) return;
  tap.el.classList.remove('off'); // ("pressed" goes out by itself a moment after the finger is up: see unpress)
  tap = null;
}
function tapEnd(e) {
  const tp = tap, t = e.changedTouches[0];
  if (!tp) return;
  const up = e.touches.length || !t ? pressCancel(tp.press) : pressUp(tp.press, t.clientX, t.clientY);
  tapDrop();
  let el = tp.el;
  if (el.isConnected) {
    if (up !== 'touchUpInside' || !tp.moved) return; // not a press, or one that the browser tells of itself
  } else { // the control is gone: the one drawn in its place, under the finger
    const under = t && !e.touches.length && document.elementFromPoint(t.clientX, t.clientY);
    el = under && under.closest('[data-act]');
    if (!el || !root.contains(el) || actKey(el) !== tp.key) return;
  }
  if (!act(el, e)) return;
  tapTaken = performance.now() + 700;
  if (e.cancelable) e.preventDefault(); // no "click" after it, where the browser was going to send one
}
document.addEventListener('touchstart', e => { // a listener of "touchstart" also enables :active in iOS Safari
  const a = document.activeElement;
  still = e.touches.length === 1 && !(a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) && !scrollsUnder(e.target);
  if (tap) { pressCancel(tap.press); tapDrop(); } // a second finger, or a touch whose end was never told
  const el = still && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el || !root.contains(el)) return;
  tap = { el, key: actKey(el), lit: pressed && (pressed.contains(el) || el.contains(pressed)) ? pressed : null, press: pressDown(el.getBoundingClientRect()), moved: false };
  // the end of a touch is told to the element it began on, and to the page above it only while the element is
  // still in the page: so it is listened for on the element itself
  e.target.addEventListener('touchend', tapEnd, { once: true, passive: false });
}, { passive: true });
// Nor does the page grow under two fingers: a zoomed page would stay zoomed on every screen that follows, with the
// clock or the main button off the edge. (CSS "touch-action" on the page says the same; iOS Safari does not obey
// "user-scalable=no" of the viewport, and tells of a pinch with its own "gesturestart".)
document.addEventListener('touchmove', e => {
  const stop = (still || e.touches.length > 1) && e.cancelable;
  if (stop) e.preventDefault();
  if (!tap) return;
  // two fingers, or a saved game that is being dragged aside to delete it: not a press
  if (e.touches.length > 1 || (Swipe.el && Swipe.mode === 'h')) { pressCancel(tap.press); tapDrop(); return; }
  if (stop) tap.moved = true;
  const t = e.touches[0], ev = pressMove(tap.press, t.clientX, t.clientY);
  if (ev) tapLight(ev === 'dragEnter');
}, { passive: false });
document.addEventListener('touchcancel', () => { if (tap) { pressCancel(tap.press); tapDrop(); } }, { passive: true });
document.addEventListener('gesturestart', e => e.preventDefault());

// A control is pressed: true if the press was taken
function act(el, e) {
  if (Date.now() < Swipe.mute) return false;
  if (!el || el.disabled) return false;
  if (e.isTrusted && performance.now() < S.inputAt && el.dataset.act !== 'sound') return false;
  Snd.unlock();
  const fn = ACTIONS[el.dataset.act];
  if (fn) fn(el.dataset, el, e);
  return true;
}
root.addEventListener('click', e => {
  if (e.isTrusted && performance.now() < tapTaken) { tapTaken = 0; return; } // the press was taken when the finger came up
  act(e.target.closest('[data-act]'), e);
});
root.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'lsearch') { if (S.sheet) S.sheet.q = el.value; filterLangs(el.value); return; }
  if (el.id === 'rnd' && S.renamingDict) { S.renamingDict.value = el.value; return; }
  if (el.id === 'rn' && S.renaming) {
    S.renaming.value = el.value;
    if (S.renaming.err) { S.renaming.err = ''; el.classList.remove('bad'); const e2 = el.closest('.pcard').querySelector('.err'); if (e2) e2.remove(); }
    return;
  }
  if (!el.classList.contains('inp')) return;
  const i = +el.dataset.i, names = S.setup.names;
  names[i] = el.value;
  // typing into the last empty row turns it into a numbered row and opens the next empty one right away
  const plist = document.getElementById('plist');
  const row = el.closest('.prow');
  if (row && el.value.trim() && row.classList.contains('add')) {
    row.classList.remove('add');
    row.querySelector('i').textContent = i + 1;
    const sp = row.querySelector('.sp');
    if (sp) sp.outerHTML = `<button class="x" data-act="del-player" data-i="${i}" aria-label="${esc(t('removePlayer', { n: i + 1 }))}">✕</button>`;
  }
  if (i === names.length - 1 && el.value.trim() && names.length < LIMITS.maxPlayers && plist) {
    names.push('');
    plist.insertAdjacentHTML('beforeend', playerRow('', names.length - 1, names.length, false));
    Flip.appear(plist.lastElementChild);
  }
  if (plist) { // the rows are keyed by their names: keep the keys in step with what is typed
    const keys = listKeys(names, 'p', true);
    plist.querySelectorAll(':scope > .prow:not(.flip-out)').forEach((row, j) => { if (keys[j]) row.dataset.k = safeKey(keys[j]); });
  }
  saveDraft();
  const dups = dupIndexes(names);
  root.querySelectorAll('.prow:not(.flip-out) .inp').forEach(inp => inp.classList.toggle('bad', dups.has(+inp.dataset.i)));
  const err = document.getElementById('dup'), next = document.getElementById('next'), count = document.getElementById('pcount');
  if (err) err.hidden = !dups.size;
  if (next) next.disabled = !!dups.size || filledNames(names).length < LIMITS.minPlayers; // one player is not a game
  if (count) count.textContent = t('playersFoot', { n: pl(filledNames(names).length, 'playersForms') });
  root.querySelectorAll('.ntag').forEach(tag => tag.classList.toggle('on', hasName(names, tag.dataset.n)));
});
// the start list fades at the bottom while there is more below; at its end the last save is whole
root.addEventListener('scroll', e => {
  const el = e.target;
  if (el.classList && el.classList.contains('sscroll')) el.classList.toggle('more', el.scrollTop + el.clientHeight < el.scrollHeight - 4);
}, true);
// the speed chart on the ratings screen
const Chart = { down: false, id: 0 };
root.addEventListener('pointerdown', e => {
  if (!e.target.closest('#tchart svg')) return;
  Chart.down = true; Chart.id = e.pointerId;
  pickGame(gameAt(e.clientX));
}, { passive: true });
root.addEventListener('pointermove', e => {
  if (!e.target.closest('#tchart svg') || !((Chart.down && e.pointerId === Chart.id) || e.pointerType === 'mouse')) return;
  pickGame(gameAt(e.clientX));
}, { passive: true });
['pointerup', 'pointercancel'].forEach(ev => root.addEventListener(ev, e => { if (e.pointerId === Chart.id) Chart.down = false; }, { passive: true }));
root.addEventListener('keydown', e => {
  const box = e.target.closest && e.target.closest('#tchart');
  if (!box || !e.target.closest('svg') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.preventDefault();
  const cur = box.dataset.n ? +box.dataset.n : (S.chart ? S.chart.N : 1);
  pickGame(cur + ((e.key === 'ArrowRight') !== rtl() ? 1 : -1)); // the arrow follows the time axis, which flips in RTL
});
root.addEventListener('keydown', e => {
  if (e.target.id !== 'rnd' || !S.renamingDict) return;
  if (e.key === 'Enter') { e.preventDefault(); finishDictRename(); }
  else if (e.key === 'Escape') { e.preventDefault(); S.renamingDict = null; render(); }
});
root.addEventListener('keydown', e => {
  if (e.target.id !== 'rn' || !S.renaming) return;
  if (e.key === 'Enter') { e.preventDefault(); finishRename(); }
  else if (e.key === 'Escape') { e.preventDefault(); S.renaming = null; render(); }
});
root.addEventListener('keydown', e => {
  const el = e.target;
  if (e.key !== 'Enter' || !el.classList.contains('inp')) return;
  e.preventDefault();
  const inputs = [...root.querySelectorAll('.prow:not(.flip-out) .inp')];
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
    Confetti.sync(S.screen === 'results' && !S.sheet);
    if (S.screen === 'turn') schedule();
    Update.look();
  }
});
window.addEventListener('pagehide', saveGame);

// ---------- playing offline, and new versions ----------
// On a site the page is kept by a worker (src/sw.js, the file sw.js next to the page): the game then opens without
// a network, always from the copy on the phone. A new version is downloaded by its own worker in the background;
// when the whole of it is on the phone that worker is "waiting", and only then does the start screen offer the
// button. The button lets the waiting worker take over and reloads the page, which now comes from the new copy.
// Without the button the new version is simply there the next time the game is opened after all its windows were
// closed. A page opened from a file has no worker and stays as it is.
const Update = {
  reg: null, asked: false, worker: null, at: 0,
  start() {
    let sw = null;
    try { sw = navigator.serviceWorker; } catch (e) { /* a frame that is not allowed one */ }
    if (!sw || !/^https?:$/.test(location.protocol)) return;
    let mine = sw.controller; // the worker this page was opened by
    // the worker of a newer version answers "about": its number and what is new in it
    sw.addEventListener('message', e => {
      const d = e.data;
      if (!d || typeof d.pickit !== 'string' || d.pickit === BUILD.version) return;
      Update.show(d.pickit, notesFor(d.notes, BUILD.version, d.pickit).filter(n => noteLines(n).length));
    });
    sw.addEventListener('controllerchange', () => {
      if (Update.asked) location.reload();
      else if (mine) Update.offer(); // another window of the game took the new version: this one is behind
      mine = sw.controller;
    });
    const begin = () => sw.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      Update.reg = reg;
      Update.at = Date.now();
      const seen = () => { if (reg.waiting && sw.controller) Update.offer(); };
      const watch = w => { if (w) w.addEventListener('statechange', seen); };
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      seen(); // downloaded during an earlier visit and still waiting
    }).catch(() => { /* no sw.js next to the page, private mode: the game runs as it is */ });
    // after the page itself has arrived: the worker does not compete with it for the network
    if (document.readyState === 'complete') begin(); else window.addEventListener('load', begin);
    window.addEventListener('online', () => Update.look(true));
  },
  // The browser looks for a new version by itself when the page is opened. A game that stays open for days (an app
  // on the home screen is rarely closed) asks again when it comes back to the screen, at most every ten minutes,
  // and when the network comes back
  look(now) {
    const reg = Update.reg;
    if (!reg || navigator.onLine === false || (!now && Date.now() - Update.at < 600e3)) return;
    Update.at = Date.now();
    try { reg.update().catch(() => { }); } catch (e) { }
  },
  // A new version is on the phone. Its worker is asked what it is; the button waits for the answer a moment, and
  // comes without a number and without notes if there is none (a worker that does not know the question)
  offer() {
    const w = (Update.reg && Update.reg.waiting) || navigator.serviceWorker.controller;
    if (!w || w === Update.worker) return;
    Update.worker = w;
    try { w.postMessage('about'); } catch (e) { }
    setTimeout(() => { if (!S.update && Update.worker === w) Update.show('', []); }, 3000);
  },
  show(v, notes) {
    const had = S.update;
    S.update = { v, notes, shown: !!had && had.shown && had.v === v };
    if (S.screen === 'start' && !S.sheet) render();
  },
  apply() {
    const w = Update.reg && Update.reg.waiting;
    if (S.update && S.update.v) Store.set('ver', S.update.v); // asked for by the player, who has seen what is new: no word about it afterwards
    if (!w) return location.reload(); // another window has let the new version in already
    Update.asked = true;
    w.postMessage('update');
    setTimeout(() => location.reload(), 4000); // should the browser not tell that the new worker took over
  },
};

// ---------- startup ----------
(function boot() {
  const nojs = document.getElementById('nojs');
  if (nojs) nojs.remove();
  const demo = /[#&]demo=(\w+)/.exec(location.hash);
  if (demo) { // the demo screens draw words from every theme: they wait for the whole page
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Demo(demo[1])); else Demo(demo[1]);
    return;
  }
  migrateSaves();
  migrateLog();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
  newsAtStart(Store.get('names', null) !== null || Store.get('ui', null) !== null);
  if (Store.get('names', null) === null) Store.set('names', rememberNames([], listSetups().flatMap(s => s.names).filter(n => typeof n === 'string' && !/^(Игрок|Player) \d+$/.test(n.trim()))));
  S.setup = freshSetup();
  if (!restoreView()) render();
  Update.start();
})();

// Demo statistics: a dozen earlier games of the family, everybody getting a little faster from game to game
function demoHistory(people, words, wordLangs) {
  const rng = makeRng(11), log = [];
  for (let k = 0; k < 14; k++) {
    const who = people.filter((_, j) => j < 3 || rng() < 0.6);
    const dg = newGame({ names: who, words, explainSec: 60, extraSec: 10, wordLangs, seed: 100 + k });
    for (let tn = 0; tn < who.length * 2; tn++) {
      const e = tn % who.length, gu = (e + 1 + Math.floor(tn / who.length)) % who.length || (e + 1) % who.length;
      const cnt = Math.max(0, Math.round(1.5 + ((e * 7 + k) % 5) * 0.35 + k * 0.2 + rng() * 2.2));
      const res = Array.from({ length: cnt }, () => ({ w: 0, ok: true, ms: Math.round(60000 / (cnt + 1)) })).concat({ w: 0, ok: false, ms: Math.round(60000 / (cnt + 1)) });
      dg.history.push({ no: tn + 1, e, g: gu === e ? (e + 1) % who.length : gu, res });
    }
    dg.id = 100 + k;
    log.push(gameEntry(dg, new Date(Date.UTC(2026, 8, 6 + k * 4, 19)).toISOString()));
  }
  return log;
}

// Demo mode for screenshots and layout checks: #demo=<screen>[&lang=<ui language>][&wl=ru,en,...]. Nothing is stored.
function Demo(which) {
  S.ui.sound = false;
  const lang = /[#&]lang=(\w+)/.exec(location.hash);
  if (lang && TEXT[lang[1]]) S.ui.lang = lang[1];
  const wl = /[#&]wl=([\w,]+)/.exec(location.hash);
  const all = pool([...Dict.cells.keys()], [], [0, 100]);
  const pick = ['вулкан', 'лабиринт', 'изобретатель', 'секрет', 'компромисс', 'парадокс'];
  const pickedIdx = pick.map(w => all.find(p => p.k === wordKey(w))).filter(Boolean).concat(pickWords(all, 34, [], makeRng(7)));
  const wordLangs = wl ? wl[1].split(',').filter(l => Dict.langs.includes(l)) : defaultWordLangs();
  const langs = [...new Set(['ru', 'en', ...wordLangs])];
  const words = pickedIdx.map(p => ({ k: p.k, t: Object.fromEntries(langs.map(l => [l, Dict.text(l, p.i)])) }));
  const isRu = S.ui.lang === 'ru';
  const names = isRu ? ['Маша', 'Петя', 'Оля', 'Папа'] : ['Anna', 'Ben', 'Chloe', 'Dad'];
  const g = newGame({ names, words, explainSec: 60, extraSec: 10, wordLangs, seed: 4 });
  g.id = 4;
  g.skips = true; // the demo shows the skip button
  const now = Date.now();
  const setupA = normalizeSetup({ names: names.slice(), sel: defaultSel(), words: 40, wordLangs });
  const someCells = [...Dict.cells.keys()];
  const setupB = normalizeSetup({ names: isRu ? ['Аня', 'Боря', 'Вика'] : ['Amy', 'Bob', 'Vic'], sel: someCells.slice(0, 4), words: 20 });
  const setupC = normalizeSetup({ names: isRu ? ['Бабушка', 'Лиза', 'Тимур'] : ['Grandma', 'Lisa', 'Tim'], sel: someCells.slice(0, 6), words: 30 });
  S.demo = {
    names: names.concat(isRu ? ['Бабушка', 'Дядя Ваня', 'Лиза', 'Тимур'] : ['Grandma', 'Uncle Bob', 'Lisa', 'Tim']),
    games: [], setups: [setupA, setupB, setupC].map((s, i) => Object.assign(s, { id: setupSig(s), savedAt: now - [2 * 3600e3, 2 * 86400e3, 21 * 86400e3][i] })), stats: null,
    custom: [{ id: 'demo', name: isRu ? 'Слова нашей семьи' : 'Our family words', words: (isRu ? 'дача бабушка самовар баня пирожок' : 'cottage grandma kettle sauna pie').split(' ') }],
  };
  g.setup = setupA;
  S.game = g;
  S.setup = Object.assign({}, setupA);
  if (which === 'tags') { S.setup.names = ['']; which = 'players'; }
  const rng = makeRng(3);
  const turnAt = (elapsedMs, wordRu) => {
    startTurn(g, now - elapsedMs, rng);
    const i = g.words.findIndex(w => wordText(w, 'ru') === wordRu);
    if (i >= 0 && i !== g.turn.word) { g.hat.push(g.turn.word); g.hat.splice(g.hat.indexOf(i), 1); g.turn.word = i; }
  };
  const playTurns = (n, guesses) => {
    for (let i = 0; i < n && !g.over; i++) {
      startTurn(g, now, rng);
      for (let k = 0; k < guesses(i); k++) { g.turn.shownAt = 0; if (guess(g, now + 3000 + 4000 * k, rng) !== 'next') break; }
      if (!g.turn.done) endTurnEarly(g, now + 60000);
      confirmTurn(g);
    }
  };
  switch (which) {
    case 'start': S.demo.games = [Object.assign({}, g, { savedAt: now - 120e3 })]; S.screen = 'start'; break;
    case 'players': case 'dicts': case 'settings': case 'rules': S.screen = which; break;
    case 'uilang': S.screen = 'start'; S.sheet = { type: 'uilang', q: '' }; break;
    // a new version waits: its number and the buttons; what is new in it; a game that has updated itself
    case 'update': case 'news': case 'updated': {
      const n = { v: NOTES.length ? NOTES[0].v : BUILD.version, notes: NOTES.slice(0, 2), shown: true };
      S.screen = 'start';
      if (which === 'updated') S.news = n; else S.update = n;
      if (which === 'news') S.sheet = { type: 'news', notes: n.notes, install: true };
      break;
    }
    case 'wordlang': S.screen = 'settings'; S.sheet = { type: 'wordlang', q: '' }; break;
    case 'handoff': S.screen = 'handoff'; break;
    case 'interrupt': playTurns(2, () => 2); S.screen = 'handoff'; S.sheet = { type: 'interrupt' }; break;
    case 'main': turnAt(21000, 'вулкан'); S.screen = 'turn'; break;
    case 'hurry': turnAt(56000, 'лабиринт'); S.screen = 'turn'; break;
    case 'extra': turnAt(62000, 'изобретатель'); S.screen = 'turn'; break;
    case 'over': turnAt(75000, 'изобретатель'); S.screen = 'turn'; break;
    case 'long': turnAt(5000, 'компромисс'); S.screen = 'turn'; break;
    case 'pause': turnAt(46000, 'вулкан'); pause(g, now); S.autoPause = 'hidden'; S.screen = 'turn'; break;
    case 'summary':
      playTurns(4, () => 1);
      turnAt(1000, 'секрет'); g.turn.shownAt = 0; guess(g, now, rng); g.turn.shownAt = 0; guess(g, now, rng); g.turn.shownAt = 0; endTurnEarly(g, now); S.screen = 'summary'; break;
    case 'replay': {
      playTurns(9, i => [4, 2, 3, 1, 4, 0, 2, 3, 1][i]);
      endGame(g, now);
      S.game = replayGame(g, 'gestures', 9);
      S.screen = 'handoff';
      break;
    }
    case 'results': case 'history': case 'ratings': case 'rename': {
      playTurns(9, i => [4, 2, 3, 1, 4, 0, 2, 3, 1][i]);
      endGame(g, now);
      const log = demoHistory(S.demo.names.slice(0, 6), words, wordLangs);
      const r = addGameToStats(foldLog(log), g);
      S.demo.log = log.concat(gameEntry(g, new Date(now).toISOString()));
      S.demo.stats = foldLog(S.demo.log);
      g.elo = r.deltas;
      g.moves = r.moves;
      S.screen = which === 'rename' ? 'ratings' : which;
      if (which === 'rename') { const top = playerTable(S.demo.stats)[0].name; S.renaming = { from: top, value: top, err: '', focus: false }; }
      break;
    }
    default: S.screen = 'start';
  }
  render();
}
// for the end-to-end tests (demo pages only): the word pool as the game computes it
if (/demo=/.test(location.hash)) window.__pickit = { pool, levelSizes, Dict, Snd, S, render, TEXT, wasm: cmWasmOn() };
