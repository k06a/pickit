#!/usr/bin/env node
// Dictionary checker: node tools/lint-dict.mjs [files...]  (no arguments: every dicts/<group>/<theme>/<age>.csv)
// The format of the dictionaries is described in tools/dict-store.mjs
// Candidate files of the generation pipeline may be named <theme>.<age>.<suffix>.tsv
import { readFileSync } from 'node:fs'
import { dirname, join, basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCsv, cellFiles, readAll, HEADER, LANGS, TODO, NONE, rarityOf } from './dict-store.mjs'
import { valid as validTranslation, norm as normTranslation } from './dict-vote.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const meta = JSON.parse(readFileSync(join(root, 'dicts/themes.json'), 'utf8'))
const themeIds = new Set(meta.themes.map(t => t.id))

// Every entry is a Russian noun, lowercase, no hyphen: one word, or a firmly established name of two words
// ("зубная щётка"); the English side is a noun or an established compound noun of at most two words
// ("traffic light"). ruChars limits each Russian word.
export const LIMITS = {
  7:  { ruWords: 2, ruChars: 10, enWords: 2, enChars: 22 },
  10: { ruWords: 2, ruChars: 16, enWords: 2, enChars: 22 },
  13: { ruWords: 2, ruChars: 16, enWords: 2, enChars: 26 },
  16: { ruWords: 2, ruChars: 16, enWords: 2, enChars: 26 },
  25: { ruWords: 2, ruChars: 20, enWords: 2, enChars: 30 }, // university and philosophy terms run longer
}
const RU = /^[а-яё]+(?: [а-яё]+)?$/
const EN = /^[A-Za-z]+(?:[' -][A-Za-z]+)*(?:')?$/
export const keyOf = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я]/g, '')
export const THEMES = meta.themes

// Problems of a single entry for the given age (empty array if the entry is fine)
export function checkEntry(ru, en, age) {
  const lim = LIMITS[age], errors = []
  if (!RU.test(ru)) errors.push(`Russian field must be one or two lowercase words (Cyrillic letters only, no hyphen): «${ru}»`)
  if (!EN.test(en)) errors.push(`English field allows only Latin letters, space, hyphen, apostrophe: «${en}»`)
  const ruW = ru.split(/[ ]/), enW = en.split(/[ ]/)
  if (ruW.length > lim.ruWords) errors.push(`too many words (${ruW.length} > ${lim.ruWords}): «${ru}»`)
  if (ruW.some(w => w.length > lim.ruChars)) errors.push(`too long (a word of more than ${lim.ruChars} letters): «${ru}»`)
  if (enW.length > lim.enWords) errors.push(`too many English words (${enW.length} > ${lim.enWords}): «${en}»`)
  if (en.length > lim.enChars) errors.push(`English too long (${en.length} > ${lim.enChars}): «${en}»`)
  return errors
}

// Checks the Russian–English pairs of one cell: [{ ru, en, n }] with n the line they came from
function lintPairs(name, theme, age, pairs, errors = []) {
  const entries = []
  if (!LIMITS[age]) return { name, errors: [`unknown age ${age}+ in ${name}: the ages are ${Object.keys(LIMITS).join(', ')}`], entries }
  const seenRu = new Map(), seenEn = new Map()
  for (const { ru, en, n } of pairs) {
    for (const e of checkEntry(ru, en, age)) errors.push(`${n}: ${e}`)
    const k = keyOf(ru), ke = keyOf(en)
    if (seenRu.has(k)) errors.push(`${n}: duplicate Russian word «${ru}» (already on line ${seenRu.get(k)})`)
    else seenRu.set(k, n)
    if (seenEn.has(ke)) errors.push(`${n}: duplicate English word «${en}» (already on line ${seenEn.get(ke)}: two different Russian words with the same translation)`)
    else seenEn.set(ke, n)
    entries.push({ ru, en, key: k, line: n })
  }
  return { name, theme, age, errors, entries }
}

// A dictionary of the game, dicts/<group>/<theme>/<age>.csv (its rows that have a Russian word), or a candidate
// file of the pipeline, <theme>.<age>[.<suffix>].tsv with "russian<TAB>english" lines
export function lintFile(path) {
  const name = basename(path)
  if (name.endsWith('.csv')) {
    const theme = basename(dirname(path)), age = Number(name.replace('.csv', ''))
    const label = `${theme}.${name.replace('.csv', '')}`
    if (!themeIds.has(theme) || !Number.isInteger(age)) return { name: label, errors: [`a dictionary must be <group>/<theme>/<age>.csv, got ${path}`], entries: [] }
    const [head, ...rows] = parseCsv(readFileSync(path, 'utf8'))
    const errors = []
    if (!head || head.join(',') !== HEADER.join(',')) errors.push(`1: the header must be ${HEADER.join(',')}`)
    const pairs = []
    rows.forEach((r, i) => {
      const n = i + 2
      if (r.length !== HEADER.length) errors.push(`${n}: expected ${HEADER.length} fields, got ${r.length}`)
      else {
        if (r[r.length - 1] !== TODO && rarityOf(r[r.length - 1]) === undefined) errors.push(`${n}: the rarity must be a whole number from 0 to 100, or ${TODO} until it is counted (node tools/rarity.mjs): «${r[r.length - 1]}»`)
        for (let c = 2; c < HEADER.length - 1; c++) {
          const v = r[c]
          if (v && v !== TODO && !validTranslation(HEADER[c], v)) errors.push(`${n}: invalid ${HEADER[c]} translation: «${v}»`)
        }
      }
      if (r.some(v => v !== v.trim() || v === '')) errors.push(`${n}: an empty field or spaces around a value (write ${TODO} for "not translated yet")`)
      const en = (r[0] || '').trim(), ru = (r[1] || '').trim()
      if (!en || en === TODO) errors.push(`${n}: the English word is required`)
      else if (ru && ru !== TODO && ru !== NONE) pairs.push({ ru, en, n })
    })
    return lintPairs(label, theme, age, pairs, errors)
  }
  const m = /^([a-z]+)\.(\d+)(?:\.[\w-]+)?\.tsv$/.exec(name)
  if (!m || !themeIds.has(m[1])) return { name, errors: [`file name must be <theme>.<age>.tsv, got ${name}`], entries: [] }
  const errors = [], pairs = []
  readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
    const n = i + 1
    if (line.trim() === '') return
    if (line !== line.trim()) errors.push(`${n}: leading or trailing whitespace`)
    const parts = line.trim().split('\t')
    if (parts.length !== 2) { errors.push(`${n}: expected exactly two TAB-separated fields: «${line}»`); return }
    pairs.push({ ru: parts[0].trim(), en: parts[1].trim(), n })
  })
  return lintPairs(name, m[1], Number(m[2]), pairs, errors)
}

// Cross-theme concepts with the same English word whose translations into other languages heavily overlap
// despite unrelated Russian words (a sign that translators followed the wrong sense of a polysemous English word)
export function findPolysemyClashes(cells = readAll()) {
  const byEn = new Map(), out = []
  for (const [id, rows] of cells) {
    const theme = id.split('.')[0]
    for (const r of rows) {
      if (!r.ru) continue
      const ek = r.en.toLowerCase()
      if (!byEn.has(ek)) byEn.set(ek, [])
      byEn.get(ek).push({ id, theme, r })
    }
  }
  for (const [en, list] of byEn) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j]
      if (a.theme === b.theme || a.r.ru.slice(0, 3) === b.r.ru.slice(0, 3)) continue
      let both = 0, same = 0
      for (const l of LANGS) {
        const va = a.r.t[l], vb = b.r.t[l]
        if (va && va !== NONE && vb && vb !== NONE) { both++; if (normTranslation(va) === normTranslation(vb)) same++ }
      }
      if (both >= 8 && same / both >= 0.7) out.push({ en, a: `${a.id} (${a.r.ru})`, b: `${b.id} (${b.r.ru})`, same, both })
    }
  }
  return out
}

export function findRarityOutliers(cells = readAll()) {
  const out = []
  for (const [id, rows] of cells) {
    const age = +id.split('.')[1]
    for (const r of rows) {
      if (r.rarity === undefined) continue
      if (age === 7 && r.rarity >= 75) out.push({ id, en: r.en, ru: r.ru, rarity: r.rarity, kind: '7+ >= 75' })
      else if (age === 25 && r.rarity <= 25) out.push({ id, en: r.en, ru: r.ru, rarity: r.rarity, kind: '25+ <= 25' })
    }
  }
  return out
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const polysemy = args.includes('--polysemy'), rarityAudit = args.includes('--rarity')
  let files = args.filter(a => a !== '--polysemy' && a !== '--rarity')
  if (!files.length) files = cellFiles().map(c => c.file)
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
  if (polysemy) {
    const clashes = findPolysemyClashes()
    clashes.forEach(c => console.log(`OVERLAP "${c.en}": ${c.a} <-> ${c.b} (${c.same}/${c.both})`))
    console.log(`Polysemy / synonym overlaps: ${clashes.length}`)
  }
  if (rarityAudit) {
    const outliers = findRarityOutliers()
    outliers.forEach(o => console.log(`RARITY ${o.kind}: ${o.id} "${o.en}" (${o.ru || '-'}) = ${o.rarity}`))
    console.log(`Rarity outliers: ${outliers.length}`)
  }
  console.log(`Total: ${total} words in ${files.length} files${bad ? `, problems: ${bad}` : ', no errors'}`)
  process.exit(bad ? 1 : 0)
}
