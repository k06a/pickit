#!/usr/bin/env node
// Packs the dictionaries for people who bring words: the CSV files of dicts/ as they are, an index and the format.
//   node tools/export-dicts.mjs [out dir]     (default build/export/pickit-dictionaries; zip the folder to send it)
//   <group>/<theme>/<age>.csv   the dictionaries (the format: tools/dict-store.mjs)
//   index.csv                   every file: group, theme, age, titles, scope, concepts, words per language
//   README.md                   the format, the rules for a word, ages, themes, languages
import { writeFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { ROOT, DICTS, META, COLUMNS, HEADER, RARITY, NONE, TODO, readAll, cellFile, formatCsv } from './dict-store.mjs';

const OUT = process.argv[2] || join(ROOT, 'build', 'export', 'pickit-dictionaries');
const NAMES = { ru: 'Russian', en: 'English', es: 'Spanish', fr: 'French', pt: 'Portuguese (Brazil)', it: 'Italian', de: 'German', uk: 'Ukrainian', be: 'Belarusian', tr: 'Turkish', id: 'Indonesian', fil: 'Filipino (Tagalog)', zh: 'Chinese (Simplified)', ja: 'Japanese', ko: 'Korean', vi: 'Vietnamese', th: 'Thai', ar: 'Arabic (Modern Standard)', fa: 'Persian', ur: 'Urdu', sw: 'Swahili', bn: 'Bengali', hi: 'Hindi', mr: 'Marathi', pa: 'Punjabi (Gurmukhi)', ta: 'Tamil', te: 'Telugu', yue: 'Cantonese (Traditional)', ha: 'Hausa', gu: 'Gujarati', yo: 'Yoruba', kn: 'Kannada', pl: 'Polish', ml: 'Malayalam', uz: 'Uzbek', am: 'Amharic', my: 'Burmese', ps: 'Pashto', om: 'Oromo', or: 'Odia', ms: 'Malay', ig: 'Igbo', nl: 'Dutch', ku: 'Kurdish (Kurmanji)', ro: 'Romanian', az: 'Azerbaijani', km: 'Khmer' };
const AGES = { 7: 'early school age: reads, thinks concretely; everyday things a child can see or do', 10: 'preteens, the end of primary school', 13: 'teenagers: abstract ideas appear', 16: 'older teens and adults', 25: 'adults: university and philosophy terms' };

rmSync(OUT, { recursive: true, force: true });
const cells = readAll();
const index = [['file', 'group', 'group_title', 'theme', 'theme_title', 'age', 'scope', 'concepts', ...COLUMNS]];
const total = Object.fromEntries(COLUMNS.map(l => [l, 0]));
let concepts = 0, none = 0;
for (const th of META.themes) {
  const gr = META.groups.find(g => g.id === th.group);
  for (const age of th.ages) {
    const id = `${th.id}.${age}`, rows = cells.get(id);
    if (!rows) continue;
    const file = relative(DICTS, cellFile(id));
    mkdirSync(dirname(join(OUT, file)), { recursive: true });
    copyFileSync(cellFile(id), join(OUT, file));
    const word = (r, l) => (l === 'en' ? r.en : l === 'ru' ? r.ru : r.t[l] === NONE ? '' : r.t[l] || '');
    const n = COLUMNS.map(l => rows.filter(r => word(r, l)).length);
    COLUMNS.forEach((l, i) => { total[l] += n[i]; });
    for (const r of rows) none += Object.values(r.t).filter(v => v === NONE).length;
    concepts += rows.length;
    index.push([file, gr.id, gr.en, th.id, th.title, age + '+', th.scope, rows.length, ...n]);
  }
}
writeFileSync(join(OUT, 'index.csv'), formatCsv(index));
writeFileSync(join(OUT, 'README.md'), `# PICKIT dictionaries

Words for a family word-explaining game ("Hat"): one player explains the word on a card, the others guess.
${concepts} concepts in ${index.length - 1} files, ${COLUMNS.length} languages. Everything is UTF-8.

## Files

- \`<group>/<theme>/<age>.csv\` — the concepts of one theme for one age. Example: \`world/animals/7.csv\`.
- \`index.csv\` — one row per file: \`file, group, group_title, theme, theme_title, age, scope, concepts\`, then the
  number of words each language has in that file. \`scope\` says what belongs to the theme.
- \`README.md\` — this description.

## A dictionary file

CSV with a header; fields with a comma or a quote are quoted the usual way ("" for a quote). Columns:

\`${HEADER.join(',')}\`

One row is one concept, the same thing named in every language. A cell of a language holds:

- the word — a noun in its dictionary form, lowercase unless the language needs a capital (German nouns);
- \`${NONE}\` — the language has no word or usual short name for this concept (untranslatable). Final: do not translate;
- \`${TODO}\` — not translated yet. Fill it in.

The game draws a concept only when it has a word in every card language the players chose; \`${NONE}\` and \`${TODO}\`
are both skipped. Rows are sorted by the English word. \`en\`, the first column, is always filled and identifies the
concept inside a file; \`ru\` may be \`${TODO}\` (a concept that came without a Russian word) or \`${NONE}\`
(Russian has no short name for it).

The last column, \`${RARITY}\`, is a number and not a word: how rare the concept is, from 0 (the most common words
of a language) to 100 (a word no corpus knows), counted from how often the word is met in texts. Leave \`${TODO}\`
there for a new concept: it is counted when the words are taken in.

## Rules for a word

- One concept sits in one file only: the theme it fits best and the youngest age that would know it.
- Russian: a noun, no hyphens; one word, or a firmly established name of two words («зубная щётка», «почтовый
  ящик») when that is what the thing is called. Each word at most 10 letters for 7+, 16 for 10+…16+, 20 for 25+.
  English: at most two words. Other languages: one word, or the shortest usual name; an established name of two
  words is a word, not a reason for a dash.
- No proper names, countries, brands, rude or frightening words, nothing a family would not explain at the table.
- The everyday word a native speaker of that age uses; never a transliteration of another language.

## Ages

${Object.entries(AGES).map(([a, d]) => `- \`${a}\` (${a}+) — ${d}`).join('\n')}

## Groups and themes

${META.groups.map(g => `### ${g.id} — ${g.en} (${g.title})\n\n${META.themes.filter(t => t.group === g.id).map(t => `- \`${t.id}\` — ${t.title}; ages ${t.ages.map(a => a + '+').join(' ')}. ${t.scope}`).join('\n')}`).join('\n\n')}

## Languages

| column | language | words now |
|---|---|---|
${COLUMNS.map(l => `| ${l} | ${NAMES[l]} | ${total[l]} |`).join('\n')}

## Bringing new words

Send files in the same layout and format: new rows for new concepts, or filled \`${TODO}\` cells in the existing rows.
A new concept needs at least \`en\`; put \`${TODO}\` in the languages you do not have and in \`${RARITY}\`.
`);
console.log(JSON.stringify({ out: OUT, files: index.length - 1, concepts, untranslatable: none, words: total }));
