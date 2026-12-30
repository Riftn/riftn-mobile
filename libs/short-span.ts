import i18n from 'i18next';

type Unit = 'day' | 'hour' | 'minute' | 'second';
type Parts = Partial<Record<Unit, number>>;
type Options = {
  /** Keeps two digits in the last part ("4m 09s"), so a running countdown doesn't jump. */
  pad?: boolean;
  /** A little longer: "2 min" instead of "2m". */
  roomy?: boolean;
};

const UNITS: Unit[] = ['day', 'hour', 'minute', 'second'];
const LETTERS = '#d|#h|#m|#s';

/**
 * Day, hour, minute and second the way each language shortens them ("one~more" where the two
 * differ). Written out because the phone's own number formatter doesn't know units everywhere.
 * A language that isn't here uses d, h, m and s.
 */
const SHORT_UNITS: Record<string, string> = {
  af: '# d.|# u.|# min.|# s.',
  am: '# ቀ|# ሰ|# ደ|# ሰ',
  ar: '# ي|# س|# د|# ث',
  az: '# gün|# saat|# dəq|# san',
  be: '# сут|# гадз|# хв|# с',
  bg: '# д|# ч|# мин|# с',
  bn: '# দিন|# ঘঃ|# মিঃ|# সেঃ',
  ca: '# d|# h|# min|# s',
  cs: '# d.|# h|# m|# s',
  da: '# d|# t|# m|# s',
  de: '# Tg.|# Std.|# Min.|# Sek.',
  el: '# η|# ώ|# λ|# δ',
  es: '#d|#h|#min|#s',
  et: '# p|# t|# min|# s',
  fa: '# روز|# ساعت|# دقیقه|# ثانیه',
  fi: '#pv|#t|#min|#s',
  fr: '#j|#h|#min|#s',
  gu: '# દિ|# ક|# મિ|# સે',
  he: '# י׳|# שע׳|# דק׳|# שנ׳',
  hi: '# दि|# घं|# मि|# से',
  hr: '# d.|# h|# m|# s',
  hu: '# nap|# ó|# p|# mp',
  hy: '# օ|#ժ|#ր|# վ',
  id: '# hr|# j|# mnt|# dtk',
  it: '#g~#gg|#h|#min|#s',
  jv: '#d|#j|# mnt|# dtk',
  ka: '# დღე|#სთ|#წთ|#წმ',
  kk: '# к.|# сағ|# мин|# с',
  km: '# ថ្ងៃ|# ម៉ោង|# នាទី|# វិនាទី',
  kn: '#ದಿ|#ಗಂ.|#ನಿಮಿ|#ಸೆಕೆಂ~# ಸೆಕೆಂ',
  ko: '#일|#시간|#분|#초',
  ku: '#r|#st|#d|#sn',
  ky: '# кн|# ст|# мүн|# сек',
  lo: '# ມ.|# ຊມ|# ນທ|# ວິ',
  lt: '# d.|# h|# min.|# s',
  lv: '# d.|# h|# min|# s',
  mg: '# d|# h|# min|# s',
  ml: '# ദി|# മ|# മി.|# സെ.',
  mn: '# хоног|# ц|# мин|# сек',
  mr: '#दि|#ता|#मि|#से',
  ms: '# h|# j|# min|# s',
  my: '# ရက်|# နာရီ|# မိနစ်|# s',
  ne: '# दिन|# घण्टा|# मिनेट|# सेकेन्ड',
  nl: '# d|# u|# m|# s',
  no: '#d|#t|#m|#s',
  om: '# d|# h|# min|# s',
  or: '#ଦିନ|#ଘଣ୍ଟା|#ମିନିଟ୍‌|#ସେକ୍',
  pa: '# ਦਿਨ|# ਘੰਟਾ~# ਘੰਟੇ|# ਮਿੰਟ|# ਸਕਿੰਟ',
  pcm: '#Dè|#Áwa|#Mínit|#Sẹ́kọn',
  pl: '# d.|# h|# min|# s',
  pt: '# dia~# dias|# h|# min|# s',
  qu: '# p|# h|# min|# s',
  ro: '# z|# h|# m|# s',
  ru: '# д.|# ч|# мин|# с',
  sa: '# d|# h|# min|# s',
  sd: '#ڏينهن|# ڪلاڪ|# منٽ|#سيڪنڊ',
  si: 'දි #|පැය #|මි #|ත #',
  sk: '# d.|# h|# min|# s',
  sq: '# ditë|# orë|# min.|# sek.',
  sr: '# д|# ч|# м|# с',
  sw: 'siku #|saa #|dak #|sek #',
  ta: '# நா|# ம.நே.|# நிமி.|# வி.',
  te: '#రో|#గం|#ని|#సె',
  tg: '# d|# h|# min|# s',
  th: '#วัน|#ชม.|#นาที|#วิ',
  ti: '# መ|# ሰ|# ደ|# ሴ',
  tk: '#g|#sg|#m|#se',
  tl: '# araw|# oras|#m|#s',
  tr: '# gün|# sa.|# dk.|# sn.',
  ug: '# كۈن|#h|#m|#s',
  uk: '#д|#г|#х|#с',
  ur: '# دن|# گھنٹہ~# گھنٹے|# منٹ|# سیکنڈ',
  uz: '# kun|# soat|# daq.|# s',
  vi: '# ngày|# giờ|# phút|# giây',
  zh: '#天|#小时|#分钟|#秒',
  zh_tw: '# 天|# 小時|# 分鐘|# 秒',
  zu: '# usuku~# suku|# hora|# umzuzu|# s',
};

/** Dialects that write the units like a bigger language does. */
const SAME_AS: Record<string, string> = {
  gsw: 'de',
  mnp: 'zh', wuu: 'zh', cjy: 'zh',
  yue: 'zh_tw',
  bho: 'hi', mag: 'hi', hne: 'hi', sck: 'hi', sdr: 'hi',
  ctg: 'bn', syl: 'bn', rkt: 'bn',
  skr: 'ur', dcc: 'ur',
  tts: 'th',
  acm: 'ar', acw: 'ar', aec: 'ar', ajp: 'ar', apd: 'ar', ary: 'ar', arz: 'ar', ayn: 'ar',
};

/** "2d 4h", "3h 12m", "45s", with the units written the way the reader's language writes them. */
export function spanText(parts: Parts, { pad = false, roomy = false }: Options = {}): string {
  const language = i18n.language || 'en';
  const units = (SHORT_UNITS[SAME_AS[language] ?? language] ?? LETTERS).split('|');
  const given = UNITS.filter((unit) => parts[unit] != null);
  return given.map((unit, index) => {
    const value = parts[unit] as number;
    const digits = pad && index > 0 && index === given.length - 1 ? 2 : 1;
    const [one, more = one] = units[UNITS.indexOf(unit)].split('~');
    const words = roomy && unit === 'minute' && one === '#m' ? '# min' : value === 1 ? one : more;
    return words.replace('#', String(value).padStart(digits, '0'));
  }).join(' ');
}

/** One part only, the biggest that fits: "45s", "12m", "5h", "3d". */
export function shortestSpan(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return spanText({ second: s });
  if (s < 3600) return spanText({ minute: Math.floor(s / 60) });
  if (s < 86400) return spanText({ hour: Math.floor(s / 3600) });
  return spanText({ day: Math.floor(s / 86400) });
}
