# PICKIT

*Pick it. Get it.*

[![Play](https://img.shields.io/badge/play-k06a.github.io%2Fpickit-F5B82E?style=flat-square)](https://k06a.github.io/pickit/)
[![Version](https://img.shields.io/github/v/tag/k06a/pickit?label=version&sort=semver&style=flat-square)](https://github.com/k06a/pickit/tags)
[![Last commit](https://img.shields.io/github/last-commit/k06a/pickit?style=flat-square)](https://github.com/k06a/pickit/commits/main)
[![License: MIT](https://img.shields.io/badge/license-MIT-1B8046?style=flat-square)](LICENSE)
![Languages](https://img.shields.io/badge/languages-47-1B8046?style=flat-square)
![Single file](https://img.shields.io/badge/single_file-works_offline-14121A?style=flat-square)
![Runtime dependencies](https://img.shields.io/badge/runtime_dependencies-none-14121A?style=flat-square)

A timed word-explaining party game (the classic "Hat" game) for one phone passed around the circle. The whole game is a single `index.html` file: no server, no account, and once it has been opened it opens again without a network.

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
- The interface in 47 languages (~78.5% of the world's population), right-to-left ones mirrored as a whole.
- Dictionaries in 47 languages: one concept per card, the same word in every language.
- Up to 3 languages on a card at once — play across languages, or learn one while playing.
- A language may be played while its translation is still growing: a word appears only when every chosen language has it.

**Words**
- 17,000 concepts in 36 topics and 5 groups, sorted by age: 7+, 10+, 13+, 16+ and 25+.
- Pick single decks, a whole topic, an age, a group, or a group for one age.
- A difficulty slider over all the chosen decks: every word has a rarity, and the words fall into five levels, from
  everyday to exotic. The track shows how many words of each level the chosen decks have; two knobs leave out the
  rare words for an easier game, the common ones for a harder one, or both. The rarest tenth is out by default.
- Your own dictionaries from any text file, kept on the phone.
- Words you saw recently come last, so games do not repeat each other.

**The game**
- 2 to 12 players. Everyone explains to everyone: the schedule goes around the circle and changes partners every round.
- Time to explain, then extra seconds when only the guesser may answer; bells, ticking in the last seconds, a turn bar that shows it all.
- Any number of words and seconds; an optional "skip a word" for −1.
- After a turn the marks can be corrected with a tap: the last word always, and in a game with skipping any word,
  between guessed and skipped.
- Before the start the game says how many turns and minutes it will take, from how fast these very players were before.
- Another round with the same words — in words, with gestures, in one word, or by drawing.
- The four screens of a turn share one frame: the clock, the players and the main button never move, only the colour changes.

**Nothing gets lost**
- A reload, a call or a locked phone pauses the turn and hides the word; the game continues where it stopped.
- Unfinished games and earlier setups wait on the home screen, with how long ago they were played.
- Names are remembered: one tap adds a player.

**Ratings**
- Elo for games of three or more, decided by points per minute of the turns a player took part in; wins, the best partner.
- Words per minute of card time, explaining and guessing: over all games for every player and pair (never per turn: turns differ in length), and game after game on one chart for everybody.
- Every finished game is kept in an append-only log on the phone; all numbers are recomputed from it, so new statistics apply to old games.
- Export and import a JSON backup of ratings, game history, remembered names and custom dictionaries to carry statistics to another phone without duplicates.

**Made to be passed around**
- One file, about 1.8 MB (1.3 MB over the network with gzip). It starts after the first 280 KB and loads the dictionaries while you type the names.
- Opens without a network after the first visit, and from a saved copy; nothing is sent anywhere.
- A new version is downloaded in the background while the old one is played; the "update" button appears only
  when all of it is on the phone, with the number of the version and what is new in it, in the language of the
  game. A game that updated itself says so once and offers the same notes. On Android and on a computer the game installs as an app, on iPhone from
  "Add to Home Screen".
- A screen that fits stands still: the page does not bounce under a finger, is not pulled down to reload and does
  not zoom under two fingers or a double tap. Only a list longer than the display scrolls, inside its own box.
- Portrait and landscape, phones and tablets; no horizontal scrolling on any screen in any language.

## How it works

### Sources

- `src/core.js` — game rules without UI: pair schedule, hat, timer, scoring, statistics, the analytics log
- `src/app.js`, `src/style.css`, `src/template.html`, `src/flip.js`, `src/press.js`, `src/i18n.js` — the UI; `src/i18n/<lang>.json` — its texts in 47 languages
- `src/notes.json` — what is new in every release, for the players, in all 47 languages (`tools/notes.mjs` reads and checks it)
- `src/sw.js` — the worker that keeps the page for playing without a network; the build writes it next to the page as `sw.js`, with the version in it
- `src/pack.js` — the coder of the data blocks: a context-mixing packer and unpacker of the dictionaries and of the UI texts (no dependency on what the browser offers)
- `src/unpack.c` — the same unpacker for WebAssembly, about twice as fast; `src/unpack.wasm` is built from it by `tools/wasm.mjs` (clang) and kept here, so a build needs no compiler
- `dicts/` — the dictionaries, described in [`dicts/README.md`](dicts/README.md):
  `dicts/<group>/<theme>/<age>.csv`, one concept per row and one column per language (`en,ru,es,fr,…`); a cell is
  the word, `-` (the language has no word for it) or `?` (not translated yet). The last column is the rarity of
  the concept, 0 to 100, from how often its words are met in texts. Groups, themes and ages are in
  `dicts/themes.json`, the words editors turned down in `dicts/rejected.txt`
  - ages follow developmental stages: 7+ early school age (reads, thinks concretely), 10+ preteens (end of primary
    school), 13+ teenagers (abstract thinking), 16+ older teens and adults, 25+ university and philosophy terms
- `tools/` — the build and the dictionary tools:
  - `build.mjs` bundles everything into one `index.html`
  - `dict-store.mjs` reads and writes the dictionaries; `lint-dict.mjs` checks them
  - `rarity.mjs` counts the rarity of the concepts that have none yet (with `rarity.py`: python3 and `wordfreq`)
  - `export-dicts.mjs` packs them with an index and the format for people who bring words
  - `dict-pipeline.mjs`, `dict-vote.mjs` — new words and translations: candidates are merged,
    reviewed and added; every translation is made twice independently and accepted when the two agree, a third one
    and an editor settle the rest
  - `e2e.mjs` — end-to-end check in Chrome; `screens.mjs` — the screenshots above
  - `bundle.mjs` reads a built `index.html` back the way the game does, for the checks of the build

### The bundle

The whole game is one `index.html` (about 1.8 MB, 1.3 MB over the network with gzip). It needs nothing else to
run, so it works from a saved copy. On the site two small files lie next to it, and the game does not depend on
either: `sw.js`, which keeps the page for playing without a network ("Without a network" below), and
`manifest.webmanifest` with the icons, by which a phone installs the game as an app. The parts of the page, in the
order they sit in the file:

| Part | Size | Share |
|---|---|---|
| Markup, meta tags, the icon | 4 KB | — |
| Styles (minified, all sizes in rem) | 46 KB | 3% |
| UI texts, 47 languages | 135 KB | 7% |
| Code (minified), the WebAssembly unpacker inside | 140 KB | 8% |
| Dictionaries, 36 themes × 47 languages | 1,475 KB | 82% |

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
`dz-t-<theme>` per theme after it. A block is a row of *columns*, one per language and one more with the rarity
of the words, each packed on its own and all written in base64. base64 adds a third, and gzip on the way to the browser takes it off again: 64 equally
likely characters cost it exactly 6 bits each. (A denser alphabet such as base122 makes the file 14% smaller on
disk and 4% *larger* over the network, because gzip cannot do the same with 7-bit characters and their two-byte
escapes. Measured, not shipped.)

**A dictionary block** holds the words of one theme language by language (`DICT_INDEX.cols`), every language the
same number of lines, the youngest age first. Line N of every language is the same concept, so nothing is keyed or
repeated: a card is line N of each chosen language. An empty line means the language has no word for the concept
or it is not translated yet; the game draws a concept only when every chosen card language has it. Ages are a list
of "`theme.age` → how many lines in a row" (`DICT_INDEX.cells`).

**Rarity.** The last column of a block has a line per word too, with one letter on it: which of twenty bands of
rarity the word falls into, `a` the most common (`DICT_INDEX.rare` is the number of bands). The bands are cut by the
build from the `rarity` column of the dictionaries so that each holds about the same number of words. The
difficulty slider of the decks screen groups them into five levels (`RARE_STOPS` in `src/app.js`): three quarters
of the words, then 15% and the rarest 10%; a segment of its track is as long as its level has words in the chosen
decks. The column is packed by the same coder with a small model of its
own, 8.5 KB for 16,657 words: 4 bits a word, about what twenty equally likely bands can be written in. With the
slider and its texts in 27 languages the page grew by 13 KB over the network, about 1%. (Sorting the words of a
deck by rarity instead, so that the order itself says it, costs as much: Russian then packs 7 KB worse without its
alphabetical order.)

**Packing** (`cmColumn` in `src/pack.js`). A column is coded bit by bit with an arithmetic coder. The chance of
every bit is mixed from the predictions of 7 to 14 counters, each found by a context: the 1, 2, 3, 4 and 6 bytes
before, the whole word so far, the line above (Russian is sorted, so it shares its beginning with the next word),
and — the largest gain — the same word in one or two *related languages* that are unpacked first: Ukrainian and
Belarusian lean on Russian, Portuguese and Italian on Spanish and English, Marathi, Punjabi, Bengali, Telugu and
Tamil on Hindi (their scripts are laid out alike in Unicode), Persian on Arabic, Urdu on Persian, Japanese on
Chinese, Korean on both, the other Latin-script languages on English (`LEAN` in `tools/build.mjs`, measured pair
by pair). A language keeps its model from theme to theme, in the order of the page. The UI texts are packed the
same way: a line per key, every language leaning on English.

| The dictionaries, 5.6 MB of text | Packed |
|---|---|
| DEFLATE (zlib 9), a block per theme | 2,009 KB |
| the same with Zopfli, as shipped up to 0.1.22 | 1,799 KB |
| LZMA (`xz -9e`), a block per theme / all in one stream | 1,750 / 1,586 KB |
| Brotli 11, a block per theme / all in one stream | 1,699 / 1,573 KB |
| this coder, every language alone | 1,336 KB |
| this coder, languages leaning on their relatives | 1,047 KB |

Words are too short and too different for a coder that looks for repeats; what is left to predict is the next
letter, and a related language predicts it best. Tried on top and not kept, each worth under 1%: a correction
table after the mixer, bit histories instead of chances, counters inherited from shorter contexts, contexts of the
word between spaces, of the endings of the leaned-on word, of words that repeat across themes.

The price is time: in JavaScript the unpacker does about 1 MB of text a second on a laptop and a quarter of that
on a slow phone, some thirty times slower than DEFLATE was. So the game unpacks only what it plays: the languages of
the cards, with Russian and English, by which a word is known (two languages of 27 are 430 KB of text), a
few milliseconds at a time while the players type their names (`Dict.warm`); whatever is needed earlier is
unpacked on the spot. A model takes 8 MB while its language is being unpacked. Everything is done in integers,
so every browser predicts exactly the bits the build did; the build unpacks every column again and compares it
with the source, and keeps packed languages in `build/zcache` by content (20 seconds from scratch, under a second
afterwards).

**The unpacker in WebAssembly.** The page carries the unpacking half of the coder a second time: `src/unpack.c`
compiled to WebAssembly, 4 KB (the page is 3 KB larger over the network), the same integers bit for bit. A model
of a language is then an instance of it with its own memory. Measured in Chromium, Russian + English:

| | JavaScript | WebAssembly |
|---|---|---|
| A laptop | 0.56 s | 0.31 s |
| The processor slowed down 4× | 2.6 s | 1.8 s |
| The processor slowed down 6× | 4.5 s | 2.6 s |

Languages that lean on others gain more (2 to 2.8 times). It is kept under 4,096 bytes on purpose: Chrome before
115 compiles nothing larger without a promise, and here everything is synchronous. Where there is no WebAssembly
(lockdown modes, no memory for an instance), the JavaScript unpacker does the work as before; packing is always
JavaScript. Both unpackers are checked against each other and against the source on every pull request, in Node
and in Chrome. A smaller table of counters would be faster still (4 MB instead of 8: 10 to 15%) but packs 1% worse.

**Without a network, and new versions.** A page cannot keep itself for later: the only thing a browser lets do
that is a service worker, and a worker has to be a file of its own. So the build writes `sw.js` (`src/sw.js`,
1 KB) next to the page, with the version of the page in it, and that is all it differs by from release to
release: a browser compares the file byte by byte every time the game is opened, and a changed byte is a new
worker.

- *Install.* A new worker downloads the page of exactly its own version (the page says it in
  `<meta name="version">`) and puts it away under that version. A page of another version or half a page is not
  taken: the site may hand out the old page for a few minutes after a release, and then the installation fails
  and is tried again at the next look. On a first visit the page comes from the browser's own cache, where it
  has just been loaded, so it is not downloaded twice.
- *Waiting.* The game that is open goes on with the old page; the page is always answered from the copy on the
  phone, with or without a network. Only now, when the whole new version is there, does the start screen show
  "A new version is ready" with the button.
- *Activate.* The button lets the new worker take over and reloads the page, which comes from the new copy; the
  copy of the old version is thrown away. Without the button the same happens by itself the next time the game is
  opened after all its windows were closed.

The browser looks for a new `sw.js` when the page is opened; a game that stays open (an app on the home screen
is rarely closed) asks again when it comes back to the screen, at most every ten minutes, and when the network
returns. The worker answers nothing but the page itself, and a browser never asks a worker for the worker's own
file: whatever a release does wrong, the next one reaches everybody. A page opened from a file has no worker and
stays as it is. iPhone keeps the copy of a site that is not on the home screen for a week without visits; the
game added to the home screen keeps it.

**What is new.** `src/notes.json` holds a few lines for every release that changes something a player can see,
each in all 47 languages of the interface; the page carries the two newest entries as plain JSON (37 KB, 17.6 KB
over the network). The page of the old version cannot know what is new in the next one, so it asks: when a new
worker is waiting, the page sends it `about`, and the worker reads the notes out of its own page, the one it has
just downloaded, and answers with its version and the notes. The line on the start screen then names the version
and offers "What's new" next to the button. The notes are not packed like the other texts on purpose: a worker
and a page of different versions must not depend on how the other unpacks. A worker that gives no answer in three
seconds leaves the line as it was before notes existed: "A new version is ready" and the button. The game remembers
the version this phone has seen (`ver` in `localStorage`): when it opens as a newer one without the button having
been pressed, it says "Updated to version …" once, with the notes of the versions in between. A phone that has
never played is told nothing.

**Storage in the browser.** Everything stays on the phone (`localStorage`): the draft of the settings, saved games,
remembered names, and the analytics log — an append-only list of finished games, renames and deletions whose format
never changes (described in `src/core.js`). Ratings, charts and averages are recomputed from the log on every
start, so a new way of counting applies to all past games.

### Commands

```sh
npm install
npm test                        # rule, packing, worker and dictionary tests; the built page unpacks into its source
npm run lint                    # dictionary checks
npm run build                   # build index.html and sw.js
node tools/e2e.mjs              # end-to-end check in Chrome: 12 parts side by side, a slow network and no network included
node tools/screens.mjs          # the screenshots of this page, the link preview and the icons of the installed app
node tools/export-dicts.mjs     # the dictionaries with an index, for people who bring words
```

## Releases

`VERSION` holds the published version (from 0.1.0). Every push to `main` that changes the game is published by
GitHub Actions (`.github/workflows/release.yml`): it checks the dictionaries and the tests, runs
`node tools/build.mjs --release`, which raises the last number and stamps the build date and time, commits
`index.html`, `sw.js`, `VERSION` and `src/notes.json` to `main` and tags `v<version>`. A release built and committed by hand is only tagged.
The version, the build time (in the player's time zone) and a link to the tag are shown at the bottom of
"How to play".

**What is new, for the players.** A change a player can see comes with an entry at the top of `src/notes.json`:
`"v": "next"` and one to three short lines in every language of the interface, the same number of lines in each.
Nobody knows the number of a release before it is built, so the release build writes it in place of `next` and
commits the file. A release without such an entry simply has no notes. `npm test` checks the file: every language,
line for line, no entry numbered ahead of its release.

The data of the page is packed by a coder of its own, so every build is checked for giving back what went in.
`test/bundle.test.mjs` (a part of `npm test`) builds the page, unpacks every word of every language and every UI
text from it and compares them with `dicts/` and `src/i18n/`; the `unpack` part of `tools/e2e.mjs` makes the page
unpack its own data in Chrome and compares that word for word. The `offline` part serves the page and its worker
as a site does and goes through their life: a first visit, the game without a network, a new version held back
on its way (no button), arrived (the button, the number and the notes of the version that waits) and taken, a
version that came without the button (it says so once), a worker that is ahead of its page. All of it runs on
every pull request (`.github/workflows/test.yml`) and on the page a release is about to publish: a mismatch stops
the release.

## License

[MIT](LICENSE)
