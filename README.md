# PICKIT

*Pick it. Get it.*

[![Play](https://img.shields.io/badge/play-k06a.github.io%2Fpickit-F5B82E?style=flat-square)](https://k06a.github.io/pickit/)
[![Version](https://img.shields.io/github/v/tag/k06a/pickit?label=version&sort=semver&style=flat-square)](https://github.com/k06a/pickit/tags)
[![Last commit](https://img.shields.io/github/last-commit/k06a/pickit?style=flat-square)](https://github.com/k06a/pickit/commits/main)
[![License: MIT](https://img.shields.io/badge/license-MIT-1B8046?style=flat-square)](LICENSE)
![Languages](https://img.shields.io/badge/languages-27-1B8046?style=flat-square)
![Single file](https://img.shields.io/badge/single_file-works_offline-14121A?style=flat-square)
![Runtime dependencies](https://img.shields.io/badge/runtime_dependencies-none-14121A?style=flat-square)

A timed word-explaining party game (the classic "Hat" game) for one phone passed around the circle. The whole game is a single `index.html` file: no server, no account, and it works offline once loaded.

- Play: https://k06a.github.io/pickit/
- Storyboard of every feature (live frames of the real game in demo mode): https://k06a.github.io/pickit/design/sketches.html

On iPhone, open the link in Safari: iOS opens a forwarded HTML file in a preview without JavaScript, and the game will not start there. On Android the file also works locally in Chrome.

## Screens

<p>
<img src="design/screens/start.png" width="195" alt="Start screen">
<img src="design/screens/players.png" width="195" alt="Players">
<img src="design/screens/dicts.png" width="195" alt="Decks: themes by age">
<img src="design/screens/settings.png" width="195" alt="Settings">
</p>
<p>
<img src="design/screens/handoff.png" width="195" alt="Passing the phone">
<img src="design/screens/main.png" width="195" alt="A turn">
<img src="design/screens/summary.png" width="195" alt="End of a turn">
<img src="design/screens/results.png" width="195" alt="Results">
</p>
<p>
<img src="design/screens/ratings.png" width="195" alt="Player ratings">
<img src="design/screens/rules.png" width="195" alt="How to play">
</p>

The pictures are taken from the built game by `node tools/screens.mjs` (demo screens in headless Chrome, 390×780
points at 2×) and squeezed to a 256-colour palette and with Zopfli, about a third of the original size.

## Features

**Languages**
- The interface in 27 languages, right-to-left ones mirrored as a whole.
- Dictionaries in 27 languages: one concept per card, the same word in every language.
- Up to 3 languages on a card at once — play across languages, or learn one while playing.
- A language may be played while its translation is still growing: a word appears only when every chosen language has it.

**Words**
- 16,600 concepts in 34 topics and 5 groups, sorted by age: 7+, 10+, 13+, 16+ and 25+.
- Pick single decks, a whole topic, an age, a group, or a group for one age.
- Your own dictionaries from any text file, kept on the phone.
- Words you saw recently come last, so games do not repeat each other.

**The game**
- 2 to 12 players. Everyone explains to everyone: the schedule goes around the circle and changes partners every round.
- Time to explain, then extra seconds when only the guesser may answer; bells, ticking in the last seconds, a turn bar that shows it all.
- Any number of words and seconds; an optional "skip a word" for −1.
- Before the start the game says how many turns and minutes it will take, from how fast these very players were before.
- Another round with the same words — in words, with gestures, in one word, or by drawing.
- The four screens of a turn share one frame: the clock, the players and the main button never move, only the colour changes.

**Nothing gets lost**
- A reload, a call or a locked phone pauses the turn and hides the word; the game continues where it stopped.
- Unfinished games and earlier setups wait on the home screen, with how long ago they were played.
- Names are remembered: one tap adds a player.

**Ratings**
- Elo for games of three or more, wins, points per turn, the best partner.
- Words per minute, explaining and guessing, game after game, on one chart for everybody.
- Every finished game is kept in an append-only log on the phone; all numbers are recomputed from it, so new statistics apply to old games.

**Made to be passed around**
- One file, about 2.7 MB. It starts after the first 250 KB and loads the dictionaries while you type the names.
- Works offline and from a saved copy; nothing is sent anywhere.
- Portrait and landscape, phones and tablets; no horizontal scrolling on any screen in any language.

## How it works

### Sources

- `src/core.js` — game rules without UI: pair schedule, hat, timer, scoring, statistics, the analytics log
- `src/app.js`, `src/style.css`, `src/template.html`, `src/flip.js`, `src/i18n.js` — the UI; `src/i18n/<lang>.json` — its texts in 27 languages
- `src/pack.js` — dictionary packing and a tiny built-in DEFLATE decoder (no dependency on what the browser offers)
- `dicts/` — the dictionaries, described in [`dicts/README.md`](dicts/README.md):
  `dicts/<group>/<theme>/<age>.csv`, one concept per row and one column per language (`en,ru,es,fr,…`); a cell is
  the word, `-` (the language has no word for it) or `?` (not translated yet). Groups, themes and ages are in
  `dicts/themes.json`, the words editors turned down in `dicts/rejected.txt`
  - ages follow developmental stages: 7+ early school age (reads, thinks concretely), 10+ preteens (end of primary
    school), 13+ teenagers (abstract thinking), 16+ older teens and adults, 25+ university and philosophy terms
- `tools/` — the build and the dictionary tools:
  - `build.mjs` bundles everything into one `index.html`
  - `dict-store.mjs` reads and writes the dictionaries; `lint-dict.mjs` checks them
  - `export-dicts.mjs` packs them with an index and the format for people who bring words
  - `dict-pipeline.mjs`, `dict-vote.mjs` — new words and translations: candidates are merged,
    reviewed and added; every translation is made twice independently and accepted when the two agree, a third one
    and an editor settle the rest
  - `e2e.mjs` — end-to-end check in Chrome; `screens.mjs` — the screenshots above

### The bundle

The whole game is one `index.html` (about 2.7 MB, 1.9 MB over the network with gzip). Nothing else is requested,
so the page works offline and from a saved copy. Its parts, in the order they sit in the file:

| Part | Size | Share |
|---|---|---|
| Markup, meta tags, the icon | 4 KB | — |
| Styles (minified, all sizes in rem) | 45 KB | 2% |
| UI texts, 27 languages | 93 KB | 4% |
| Code (minified) | 110 KB | 4% |
| Dictionaries, 34 themes × 27 languages | 2,401 KB | 91% |

**The game runs while the page is still loading.** The code comes before the dictionaries, so the game is on the
screen after the first 250 KB, 9% of the file; the dictionaries follow, one block per theme, in the order of the
decks screen from top to bottom. The browser parses the page as it arrives, and a block is usable once the parser
has moved past it (the next element exists, or the page has finished loading). On the decks screen the themes that
have not arrived wait with their boxes off and wake up in place as their blocks come; a bar in the foot counts the
themes. A game whose chosen decks are all in can start while the rest is loading; one that needs more waits with
the same bar on the start button's screen. A saved game needs no dictionaries: its words are stored with it.

Measured in Chrome over a throttled connection (gzip, 300 ms latency) on version 0.1.12, when the file was
1.8 MB. The file is now half as large again, so "everything" takes about that much longer; the part before the
dictionaries has hardly grown:

| Network | Before: game on screen | Now: game on screen | Now: first theme | Now: everything |
|---|---|---|---|---|
| 400 kbit/s | 24.2 s | 2.9 s | 4.5 s | 23.5 s |
| 1,600 kbit/s | 6.3 s | 1.0 s | 1.4 s | 6.1 s |

Only the first visit over a slow network gains: later visits come from the browser cache, a saved copy from disk.

**Data blocks.** Texts and dictionaries sit in the page as `<script type="application/octet-stream" id="dz-…">`
blocks, which the browser does not run: `dz-ui` with the UI texts of all languages, before the code, and one
`dz-t-<theme>` per theme after it. A block is plain UTF-8 text packed as a raw DEFLATE stream and written in
base64. base64 adds a third, and gzip on the way to the browser takes it off again.

**A dictionary block** holds the words of one theme language by language: the lines of the first language, then of
the second, and so on (`DICT_INDEX.cols`), every language the same number of lines, the youngest age first. Line N
of every language is the same concept, so nothing is keyed or repeated: a card is line N of each chosen language.
An empty line means the language has no word for the concept or it is not translated yet; the game draws a concept
only when every chosen card language has it. Ages are a list of "`theme.age` → how many lines in a row"
(`DICT_INDEX.cells`). A theme is unpacked when a game first needs it.

**What the layout costs.** A block per language packs best (the same script side by side), a block per theme lets
the page be used as it loads. Per theme is 6.5% larger; putting the languages that share words next to each other
inside a block (Russian, Ukrainian, Belarusian; the Romance languages; Hindi and Marathi…) brings that down to
3.5%, 55 KB. Other layouts measured with DEFLATE: all languages in one stream +2%, concepts interleaved row by row
+29%. Brotli over everything would be 18% smaller but needs a far heavier unpacker in the page.

**Packing.** Ordinary builds use zlib at level 9. A release (`--release`, or `--zopfli` to try) packs every block
with Zopfli, the dev dependency `@gfx/zopfli` (WebAssembly, installed by `npm install`): 1,000 iterations, a thread
per block, the same format and the same unpacker, about 6% smaller. Every block is unpacked and compared with its
source; packed blocks are cached in `build/zcache` by content, so a release takes a few minutes the first time (five to six on
four cores) and seconds afterwards, and new words repack only their theme. Without the package a release falls back
to zlib.

**Storage in the browser.** Everything stays on the phone (`localStorage`): the draft of the settings, saved games,
remembered names, and the analytics log — an append-only list of finished games, renames and deletions whose format
never changes (described in `src/core.js`). Ratings, charts and averages are recomputed from the log on every
start, so a new way of counting applies to all past games.

### Commands

```sh
npm install
npm test                        # rule, packing and dictionary tests
npm run lint                    # dictionary checks
npm run build                   # build index.html
node tools/e2e.mjs              # end-to-end check in Chrome: 8 parts side by side, a slow network included
node tools/screens.mjs          # the screenshots of this page and the link preview
node tools/export-dicts.mjs     # the dictionaries with an index, for people who bring words
```

## Releases

`VERSION` holds the published version (from 0.1.0). Every push to `main` that changes the game is published by
GitHub Actions (`.github/workflows/release.yml`): it checks the dictionaries and the tests, runs
`node tools/build.mjs --release`, which raises the last number and stamps the build date and time, commits
`index.html` and `VERSION` to `main` and tags `v<version>`. A release built and committed by hand is only tagged.
The version, the build time (in the player's time zone) and a link to the tag are shown at the bottom of
"How to play".

## License

[MIT](LICENSE)
