// Languages of the interface and of the word cards. TEXT (all UI strings, from src/i18n/<lang>.json)
// is unpacked before this file. Names: English name, and the name in the language itself.
const LANGS = [
  { id: 'en', en: 'English', self: 'English' },
  { id: 'zh', en: 'Chinese', self: '中文' },
  { id: 'hi', en: 'Hindi', self: 'हिन्दी' },
  { id: 'es', en: 'Spanish', self: 'Español' },
  { id: 'ar', en: 'Arabic', self: 'العربية', rtl: true },
  { id: 'fr', en: 'French', self: 'Français' },
  { id: 'bn', en: 'Bengali', self: 'বাংলা' },
  { id: 'pt', en: 'Portuguese', self: 'Português' },
  { id: 'ru', en: 'Russian', self: 'Русский' },
  { id: 'id', en: 'Indonesian', self: 'Bahasa Indonesia' },
  { id: 'ur', en: 'Urdu', self: 'اردو', rtl: true },
  { id: 'de', en: 'German', self: 'Deutsch' },
  { id: 'ja', en: 'Japanese', self: '日本語' },
  { id: 'mr', en: 'Marathi', self: 'मराठी' },
  { id: 'te', en: 'Telugu', self: 'తెలుగు' },
  { id: 'tr', en: 'Turkish', self: 'Türkçe' },
  { id: 'ta', en: 'Tamil', self: 'தமிழ்' },
  { id: 'vi', en: 'Vietnamese', self: 'Tiếng Việt' },
  { id: 'ko', en: 'Korean', self: '한국어' },
  { id: 'fa', en: 'Persian', self: 'فارسی', rtl: true },
  { id: 'it', en: 'Italian', self: 'Italiano' },
  { id: 'sw', en: 'Swahili', self: 'Kiswahili' },
  { id: 'pa', en: 'Punjabi', self: 'ਪੰਜਾਬੀ' },
  { id: 'th', en: 'Thai', self: 'ไทย' },
  { id: 'fil', en: 'Filipino', self: 'Filipino' },
];
const LANG = Object.fromEntries(LANGS.map(l => [l.id, l]));
const langLabel = id => { const l = LANG[id]; return !l ? id : l.en === l.self ? l.en : `${l.en} (${l.self})`; };

// The user's languages from the browser, mapped to the supported ones, in order of preference
function localeLangs() {
  const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']);
  const out = [];
  for (const tag of list) {
    let base = String(tag || '').toLowerCase().split(/[-_]/)[0];
    if (base === 'tl') base = 'fil';
    if (LANG[base] && !out.includes(base)) out.push(base);
  }
  return out;
}

// Plural forms are objects keyed by CLDR categories: { one, few, many, other }
const pluralRules = {};
function plural(lang, n, forms) {
  if (!forms) return '';
  if (Array.isArray(forms)) forms = { one: forms[0], few: forms[1], many: forms[2] || forms[1], other: forms[1] };
  let cat = 'other';
  try { cat = (pluralRules[lang] || (pluralRules[lang] = new Intl.PluralRules(lang))).select(n); } catch (e) { cat = n === 1 ? 'one' : 'other'; }
  return forms[cat] || forms.other || forms.one || '';
}
