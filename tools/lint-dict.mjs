#!/usr/bin/env node
// Dictionary checker: node tools/lint-dict.mjs [files...]  (no arguments: all dicts/*.tsv)
// Line format: russian word<TAB>english word
// Candidate files of the generation pipeline may be named <theme>.<age>.<suffix>.tsv
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const meta = JSON.parse(readFileSync(join(root, 'dicts/themes.json'), 'utf8'))
const themeIds = new Set(meta.themes.map(t => t.id))

// Every entry is a single Russian noun (one word, lowercase, no hyphen); the English side is
// a noun or an established compound noun of at most two words ("traffic light")
export const LIMITS = {
  7:  { ruWords: 1, ruChars: 10, enWords: 2, enChars: 16 },
  10: { ruWords: 1, ruChars: 16, enWords: 2, enChars: 22 },
  13: { ruWords: 1, ruChars: 16, enWords: 2, enChars: 26 },
  16: { ruWords: 1, ruChars: 16, enWords: 2, enChars: 26 },
  25: { ruWords: 1, ruChars: 20, enWords: 2, enChars: 30 }, // university and philosophy terms run longer
}
const RU = /^[а-яё]+$/
const EN = /^[A-Za-z]+(?:[' -][A-Za-z]+)*(?:')?$/
export const keyOf = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я]/g, '')
export const THEMES = meta.themes

// Problems of a single entry for the given age (empty array if the entry is fine)
export function checkEntry(ru, en, age) {
  const lim = LIMITS[age], errors = []
  if (!RU.test(ru)) errors.push(`Russian field must be one lowercase word (Cyrillic letters only, no space or hyphen): «${ru}»`)
  if (!EN.test(en)) errors.push(`English field allows only Latin letters, space, hyphen, apostrophe: «${en}»`)
  const ruW = ru.split(/[ ]/), enW = en.split(/[ ]/)
  if (ruW.length > lim.ruWords) errors.push(`too many words (${ruW.length} > ${lim.ruWords}): «${ru}»`)
  if (ru.length > lim.ruChars) errors.push(`too long (${ru.length} > ${lim.ruChars}): «${ru}»`)
  if (ru.split(/[ -]/).some(w => w.length > 16)) errors.push(`word longer than 16 letters: «${ru}»`)
  if (enW.length > lim.enWords) errors.push(`too many English words (${enW.length} > ${lim.enWords}): «${en}»`)
  if (en.length > lim.enChars) errors.push(`English too long (${en.length} > ${lim.enChars}): «${en}»`)
  return errors
}

export function lintFile(path) {
  const name = basename(path)
  const m = /^([a-z]+)\.(\d+)(?:\.[\w-]+)?\.tsv$/.exec(name)
  const errors = [], entries = []
  if (!m || !themeIds.has(m[1])) return { name, errors: [`file name must be <theme>.<age>.tsv, got ${name}`], entries }
  const age = Number(m[2])
  if (!LIMITS[age]) return { name, errors: [`unknown age ${age}+ in ${name}: the ages are ${Object.keys(LIMITS).join(', ')}`], entries }
  const seenRu = new Map(), seenEn = new Map()
  const lines = readFileSync(path, 'utf8').split('\n')
  lines.forEach((line, i) => {
    const n = i + 1
    if (line.trim() === '') return
    if (line !== line.trim()) errors.push(`${n}: leading or trailing whitespace`)
    const parts = line.trim().split('\t')
    if (parts.length !== 2) { errors.push(`${n}: expected exactly two TAB-separated fields: «${line}»`); return }
    const [ru, en] = parts.map(s => s.trim())
    for (const e of checkEntry(ru, en, age)) errors.push(`${n}: ${e}`)
    const k = keyOf(ru), ke = keyOf(en)
    if (seenRu.has(k)) errors.push(`${n}: duplicate Russian word «${ru}» (already on line ${seenRu.get(k)})`)
    else seenRu.set(k, n)
    if (seenEn.has(ke)) errors.push(`${n}: duplicate English word «${en}» (already on line ${seenEn.get(ke)}: two different Russian words with the same translation)`)
    else seenEn.set(ke, n)
    entries.push({ ru, en, key: k, line: n })
  })
  return { name, theme: m[1], age, errors, entries }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let files = process.argv.slice(2)
  if (!files.length) files = readdirSync(join(root, 'dicts')).filter(f => f.endsWith('.tsv')).sort().map(f => join(root, 'dicts', f))
  let bad = 0, total = 0
  const byTheme = new Map()
  for (const f of files) {
    let r
    try { r = lintFile(f) } catch (e) { console.log(`ERROR ${f}: ${e.message}`); bad++; continue }
    total += r.entries.length
    if (r.errors.length) { bad++; console.log(`ERRORS ${r.name} (${r.entries.length} lines):`); r.errors.slice(0, 60).forEach(e => console.log('  ' + e)); if (r.errors.length > 60) console.log(`  … and ${r.errors.length - 60} more`) }
    else console.log(`OK ${r.name}: ${r.entries.length}`)
    if (r.theme) { if (!byTheme.has(r.theme)) byTheme.set(r.theme, []); byTheme.get(r.theme).push(r) }
  }
  // the same word in different ages of one theme
  for (const [theme, rs] of byTheme) {
    const seen = new Map()
    for (const r of rs.sort((a, b) => a.age - b.age)) for (const e of r.entries) {
      if (seen.has(e.key) && seen.get(e.key) !== r.age) { console.log(`DUPLICATE in theme ${theme}: «${e.ru}» is in both ${seen.get(e.key)}+ and ${r.age}+ (line ${e.line} of ${r.name})`); bad++ }
      else if (!seen.has(e.key)) seen.set(e.key, r.age)
    }
  }
  console.log(`Total: ${total} words in ${files.length} files${bad ? `, problems: ${bad}` : ', no errors'}`)
  process.exit(bad ? 1 : 0)
}
