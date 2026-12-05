// Languages of the interface and of the word cards. TEXT (all UI strings, from src/i18n/<lang>.json)
// is unpacked before this file. Names: English name, and the name in the language itself;
// the flag is a country where the language is widely spoken (a language is not a country, but flags are easy to find)
const LANGS = [
  { id: 'en', en: 'English', self: 'English', flag: '🇬🇧' },
  { id: 'zh', en: 'Chinese', self: '中文', flag: '🇨🇳' },
  { id: 'hi', en: 'Hindi', self: 'हिन्दी', flag: '🇮🇳' },
  { id: 'es', en: 'Spanish', self: 'Español', flag: '🇪🇸' },
  { id: 'ar', en: 'Arabic', self: 'العربية', rtl: true, flag: '🇸🇦' },
  { id: 'fr', en: 'French', self: 'Français', flag: '🇫🇷' },
  { id: 'bn', en: 'Bengali', self: 'বাংলা', flag: '🇧🇩' },
  { id: 'pt', en: 'Portuguese', self: 'Português', flag: '🇧🇷' },
  { id: 'ru', en: 'Russian', self: 'Русский', flag: '🇷🇺' },
  { id: 'uk', en: 'Ukrainian', self: 'Українська', flag: '🇺🇦' },
  { id: 'be', en: 'Belarusian', self: 'Беларуская', flag: '🇧🇾' },
  { id: 'id', en: 'Indonesian', self: 'Bahasa Indonesia', flag: '🇮🇩' },
  { id: 'ur', en: 'Urdu', self: 'اردو', rtl: true, flag: '🇵🇰' },
  { id: 'de', en: 'German', self: 'Deutsch', flag: '🇩🇪' },
  { id: 'ja', en: 'Japanese', self: '日本語', flag: '🇯🇵' },
  { id: 'mr', en: 'Marathi', self: 'मराठी', flag: '🇮🇳' },
  { id: 'te', en: 'Telugu', self: 'తెలుగు', flag: '🇮🇳' },
  { id: 'tr', en: 'Turkish', self: 'Türkçe', flag: '🇹🇷' },
  { id: 'ta', en: 'Tamil', self: 'தமிழ்', flag: '🇮🇳' },
  { id: 'vi', en: 'Vietnamese', self: 'Tiếng Việt', flag: '🇻🇳' },
  { id: 'ko', en: 'Korean', self: '한국어', flag: '🇰🇷' },
  { id: 'fa', en: 'Persian', self: 'فارسی', rtl: true, flag: '🇮🇷' },
  { id: 'it', en: 'Italian', self: 'Italiano', flag: '🇮🇹' },
  { id: 'sw', en: 'Swahili', self: 'Kiswahili', flag: '🇹🇿' },
  { id: 'pa', en: 'Punjabi', self: 'ਪੰਜਾਬੀ', flag: '🇮🇳' },
  { id: 'th', en: 'Thai', self: 'ไทย', flag: '🇹🇭' },
  { id: 'fil', en: 'Filipino', self: 'Filipino', flag: '🇵🇭' },
  { id: 'yue', en: 'Cantonese', self: '粵語', flag: '🇭🇰' },
  { id: 'ha', en: 'Hausa', self: 'Hausa', flag: '🇳🇬' },
  { id: 'gu', en: 'Gujarati', self: 'ગુજરાતી', flag: '🇮🇳' },
  { id: 'yo', en: 'Yoruba', self: 'Yorùbá', flag: '🇳🇬' },
  { id: 'kn', en: 'Kannada', self: 'ಕನ್ನಡ', flag: '🇮🇳' },
  { id: 'pl', en: 'Polish', self: 'Polski', flag: '🇵🇱' },
  { id: 'ml', en: 'Malayalam', self: 'മലയാളം', flag: '🇮🇳' },
  { id: 'uz', en: 'Uzbek', self: 'Oʻzbekcha', flag: '🇺🇿' },
  { id: 'am', en: 'Amharic', self: 'አማርኛ', flag: '🇪🇹' },
  { id: 'my', en: 'Burmese', self: 'မြန်မာ', flag: '🇲🇲' },
  { id: 'ps', en: 'Pashto', self: 'پښتو', rtl: true, flag: '🇦🇫' },
  { id: 'om', en: 'Oromo', self: 'Afaan Oromoo', flag: '🇪🇹' },
  { id: 'or', en: 'Odia', self: 'ଓଡ଼ିଆ', flag: '🇮🇳' },
  { id: 'ms', en: 'Malay', self: 'Bahasa Melayu', flag: '🇲🇾' },
  { id: 'ig', en: 'Igbo', self: 'Igbo', flag: '🇳🇬' },
  { id: 'nl', en: 'Dutch', self: 'Nederlands', flag: '🇳🇱' },
  { id: 'ku', en: 'Kurdish', self: 'Kurmancî', flag: '☀️' },
  { id: 'ro', en: 'Romanian', self: 'Română', flag: '🇷🇴' },
  { id: 'az', en: 'Azerbaijani', self: 'Azərbaycanca', flag: '🇦🇿' },
  { id: 'km', en: 'Khmer', self: 'ខ្មែរ', flag: '🇰🇭' },
];
const LANG = Object.fromEntries(LANGS.map(l => [l.id, l]));
const langLabel = id => { const l = LANG[id]; return !l ? id : l.en === l.self ? l.en : `${l.en} (${l.self})`; };
const langFlag = id => (LANG[id] && LANG[id].flag) || '';

// The user's languages from the browser, mapped to the supported ones, in order of preference
function localeLangs() {
  const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']);
  const out = [];
  for (const tag of list) {
    const low = String(tag || '').toLowerCase();
    let base = low.split(/[-_]/)[0];
    if (base === 'tl') base = 'fil';
    else if (base === 'zh' && /hant|hk|tw|mo/.test(low)) base = 'yue';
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
