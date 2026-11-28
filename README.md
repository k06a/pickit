# PICKIT

*Pick it. Get it.*

A timed word-explaining party game (the classic "Hat" game) for one phone passed around the circle. The whole game is a single `index.html` file: no server, and it works offline once loaded.

- Play: https://k06a.github.io/pickit/
- Storyboard of every feature (live frames of the real game in demo mode): https://k06a.github.io/pickit/design/sketches.html

On iPhone, open the link in Safari: iOS opens a forwarded HTML file in a preview without JavaScript, and the game will not start there. On Android the file also works locally in Chrome.

## How it works

- `src/core.js` — game rules without UI (pair schedule, hat, timer, scoring)
- `src/app.js`, `src/style.css`, `src/i18n.js`, `src/template.html` — UI in Russian and English
- `src/pack.js` — dictionary packing and a tiny built-in DEFLATE decoder
- `dicts/<group>/<theme>/<age>.csv` — dictionaries, one concept per row and one column per language
  (`en,ru,es,fr,…`); a cell is the word, `-` (the language has no word for it) or `?` (not translated yet).
  Groups, themes and ages are in `dicts/themes.json`, the words editors turned down in `dicts/rejected.txt`
  - `tools/dict-store.mjs` reads and writes them; `tools/export-dicts.mjs` packs them with an index and a
    description of the format for people who bring words
  - ages follow developmental stages: 7+ early school age (reads, thinks concretely), 10+ preteens (end of primary school),
    13+ teenagers (abstract thinking), 16+ older teens and adults
- `tools/build.mjs` — bundles everything into one minified `index.html` with compressed dictionaries

```sh
npm install
npm test            # rule tests
npm run lint        # dictionary checks
npm run build       # build index.html
node tools/e2e.mjs  # end-to-end check in Chrome
```

## Releases

`VERSION` holds the published version (from 0.1.0). To publish: `node tools/build.mjs --release` raises the last
number and stamps the build date and time, then commit, tag `v<version>` and push with the tags. The version, the
build time (in the player's time zone) and a link to the tag are shown at the bottom of "How to play".
