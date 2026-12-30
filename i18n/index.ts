import './intl-language-codes';
import { normalizeLanguageCode } from './language-code';
import { applyDateLocale } from './date-locale';
import manifest from './locale-manifest.json';
import packUpdates from './pack-updates.json';
import { noteWork } from '../libs/workNotes';
/**
 * i18n Configuration — Mobile (Expo/React Native)
 *
 * English is always bundled. Other languages are lazy-loaded on demand.
 * Works with expo-localization for device locale detection.
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import { languageForCountry } from '../libs/country-language';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MMKV } from 'react-native-mmkv';
import { I18nManager } from 'react-native';

/**
 * Locales written right to left. Arabic and its regional forms, Persian, Urdu
 * and the other Arabic-script languages this app ships, plus Hebrew.
 */
const RTL_LANGUAGES = new Set([
  'ar', 'acm', 'acw', 'aec', 'ajp', 'apd', 'ary', 'arz', 'ayn',
  'dcc', 'fa', 'he', 'pbt', 'ps', 'sd', 'skr', 'ug', 'ur',
]);

export const isRtlLanguage = (lang: string): boolean => RTL_LANGUAGES.has(lang);

/**
 * Keep the layout left to right in every language, Arabic included.
 *
 * Mirroring the whole app for Arabic moved names and avatars to the right and
 * pushed the side menu off screen. Readers asked for the English layout with
 * only the words in Arabic: text still lines up right to left by itself
 * because Text uses its natural alignment. React Native reads the direction
 * at startup, so this returns true when a mirrored phone needs one reload.
 */
export function applyLayoutDirection(_lang: string): boolean {
  const wasRtl = I18nManager.isRTL;
  I18nManager.allowRTL(false);
  I18nManager.forceRTL(false);
  return wasRtl;
}

import en from './locales/en.json';
import { rememberWords } from './remember-words';
import { fillMissingPluralForms } from './plural-fallback';
import { sayOne } from './one-count';
import { isArabic } from './arabic-age';

import { shortenCounterPlaceholder } from '../libs/format-count';
const STORAGE_KEY = 'user-preferred-language';

// All supported languages (mirrors web app exactly)
export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk' },
  { code: 'dcc', name: 'Deccan', nativeName: 'دکنی' },
  { code: 'dyu', name: 'Jula', nativeName: 'Julakan' },
  { code: 'om', name: 'Oromo', nativeName: 'Afaan Oromoo' },
  { code: 'af', name: 'Afrikaans', nativeName: 'Afrikaans' },
  { code: 'az', name: 'Azerbaijani', nativeName: 'Azərbaycan' },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'acm', name: 'Arabic, Mesopotamian Spoken', nativeName: 'عراقي' },
  { code: 'acw', name: 'Arabic, Hijazi Spoken', nativeName: 'حجازي' },
  { code: 'aec', name: "Arabic, Sa'idi Spoken", nativeName: 'صعيدي' },
  { code: 'ajp', name: 'Arabic, South Levantine Spoken', nativeName: 'شامي' },
  { code: 'ayn', name: 'Arabic, Sanaani Spoken', nativeName: 'صنعاني' },
  { code: 'apd', name: 'Arabic, Sudanese Spoken', nativeName: 'عربي سوداني' },
  { code: 'bho', name: 'Bhojpuri', nativeName: 'भोजपुरी' },
  { code: 'be', name: 'Belarusian', nativeName: 'Беларуская' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български' },
  { code: 'my', name: 'Burmese', nativeName: 'မြန်မာ' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština' },
  { code: 'zh', name: 'Chinese (Simplified)', nativeName: '简体中文' },
  { code: 'zh_tw', name: 'Chinese (Traditional)', nativeName: '繁體中文' },
  { code: 'cjy', name: 'Chinese, Jinyu', nativeName: '晋语' },
  { code: 'mnp', name: 'Chinese, Min Bei', nativeName: '闽北语' },
  { code: 'ctg', name: 'Chittagonian', nativeName: 'চাটগাঁইয়া' },
  { code: 'hne', name: 'Chhattisgarhi', nativeName: 'छत्तीसगढ़ी' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'arz', name: 'Egyptian Arabic', nativeName: 'مصرى' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά' },
  { code: 'gsw', name: 'Swiss German', nativeName: 'Schwyzerdütsch' },
  { code: 'ha', name: 'Hausa', nativeName: 'Hausa' },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית' },
  { code: 'ka', name: 'Georgian', nativeName: 'ქართული' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'hr', name: 'Croatian', nativeName: 'Hrvatski' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar' },
  { code: 'ig', name: 'Igbo', nativeName: 'Igbo' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'jv', name: 'Javanese', nativeName: 'Basa Jawa' },
  { code: 'kk', name: 'Kazakh', nativeName: 'Қазақша' },
  { code: 'ku', name: 'Kurdish', nativeName: 'Kurdî' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'lo', name: 'Lao', nativeName: 'ລາວ' },
  { code: 'mag', name: 'Magahi', nativeName: 'मगही' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'mn', name: 'Mongolian', nativeName: 'Монгол' },
  { code: 'mg', name: 'Malagasy', nativeName: 'Malagasy' },
  { code: 'yue', name: 'Cantonese', nativeName: '廣東話' },
  { code: 'wuu', name: 'Wu Chinese', nativeName: '吴语' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu' },
  { code: 'ary', name: 'Moroccan Arabic', nativeName: 'الدارجة' },
  { code: 'km', name: 'Khmer', nativeName: 'ខ្មែរ' },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली' },
  { code: 'pcm', name: 'Nigerian Pidgin', nativeName: 'Naijá' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی' },
  { code: 'wes', name: 'Pidgin, Cameroon', nativeName: 'Kamtok' },
  { code: 'pbt', name: 'Pashto, Southern', nativeName: 'پښتو' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'qu', name: 'Quechua', nativeName: 'Runasimi' },
  { code: 'rkt', name: 'Rangpuri', nativeName: 'রংপুরী' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'sdr', name: 'Sadri', nativeName: 'सादरी' },
  { code: 'skr', name: 'Saraiki', nativeName: 'سرائیکی' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'sr', name: 'Serbian', nativeName: 'Српски' },
  { code: 'si', name: 'Sinhala', nativeName: 'සිංහල' },
  { code: 'so', name: 'Somali', nativeName: 'Soomaali' },
  { code: 'sk', name: 'Slovak', nativeName: 'Slovenčina' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili' },
  { code: 'syl', name: 'Sylheti', nativeName: 'ꠍꠤꠟꠐꠤ' },
  { code: 'tl', name: 'Tagalog', nativeName: 'Tagalog' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'tts', name: 'Thai, Northeastern', nativeName: 'อีสาน' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
  { code: 'uz', name: 'Uzbek', nativeName: 'Oʻzbek' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्' },
  { code: 'yo', name: 'Yoruba', nativeName: 'Yorùbá' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi' },
  { code: 'zu', name: 'Zulu', nativeName: 'isiZulu' },
  { code: 'ti', name: 'Tigrinya', nativeName: 'ትግርኛ' },
  { code: 'ca', name: 'Catalan', nativeName: 'Català' },
  { code: 'lt', name: 'Lithuanian', nativeName: 'Lietuvių' },
  { code: 'et', name: 'Estonian', nativeName: 'Eesti' },
  { code: 'lv', name: 'Latvian', nativeName: 'Latviešu' },
  { code: 'mi', name: 'Maori', nativeName: 'Māori' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ' },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي' },
  { code: 'sq', name: 'Albanian', nativeName: 'Shqip' },
  { code: 'ug', name: 'Uyghur', nativeName: 'ئۇيغۇرچە' },
  { code: 'tg', name: 'Tajik', nativeName: 'Тоҷикӣ' },
  { code: 'tk', name: 'Turkmen', nativeName: 'Türkmen' },
  { code: 'hy', name: 'Armenian', nativeName: 'Հայերեն' },
  { code: 'ky', name: 'Kyrgyz', nativeName: 'Кыргызча' }
];

/** The language list shows one Arabic; the spoken ones stay for whoever already picked one. */
export const languageChoices = (current?: string) =>
  SUPPORTED_LANGUAGES.filter((l) => l.code === 'ar' || l.code === current || !isArabic(l.code));

// Lazy-loaders for all non-English locales
// An update names packs that were live when it was built (pack-updates.json),
// not its own version: those may never be hosted.
const packVersion = packUpdates.base || manifest.version;
const packOrigin = process.env.EXPO_PUBLIC_LOCALE_PACK_ORIGIN || 'https://riftn.com';
// Slow routes (China without a VPN) can take well over 8 s for the larger
// packs; aborting early used to leave the whole app in English.
const PACK_TIMEOUT_MS = 20_000;
// Pack failures were swallowed, so nobody could see why a language never
// arrived. One warn row per language and group per launch.
const reportedPackFailures = new Set<string>();
function reportPackFailure(lang: string, group: string, stage: string, error: unknown, startedAt: number) {
  const id = `${lang}:${group}:${stage}`;
  if (reportedPackFailures.has(id)) return;
  reportedPackFailures.add(id);
  try {
    // Required lazily: the reporter must not load before i18n at startup.
    const { reportError } = require('../libs/errorReporter') as typeof import('../libs/errorReporter');
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    reportError('LocalePacks', [`locale pack ${stage} failed: ${message}`], {
      level: 'warn',
      metadata: { lang, group, stage, ms: Date.now() - startedAt, origin: packOrigin, version: packVersion },
    });
  } catch { /* Reporting is best effort. */ }
}
// Downloaded packs live in their own MMKV file, never AsyncStorage. On Android
// AsyncStorage is one SQLite file capped at 6 MB; a single language is ~0.9 MB
// and every translation update used to add a fresh copy without dropping the
// old one, until the file was full and sign-in failed with SQLITE_FULL.
// Keep the last usable copy of each pack until its replacement downloads.
const packStore = new MMKV({ id: 'locale-packs' });
const LEGACY_PACK_PREFIX = 'locale-pack:';
// The chosen language, kept here too because this store answers at once. Read
// from AsyncStorage alone, the language only started loading ~200 ms into a
// launch, and the first screen waited for it.
const LANGUAGE_MIRROR = 'preferred-language';
const rememberLanguage = (code: string) => {
  try { packStore.set(LANGUAGE_MIRROR, code); } catch { /* AsyncStorage still has it. */ }
};
const rememberedLanguage = (): string | undefined => {
  try { return packStore.getString(LANGUAGE_MIRROR); } catch { return undefined; }
};
// Move packs out of the small shared AsyncStorage database, including the last
// version so a first launch after updating can still use it offline.
const migrateLegacyPacks = AsyncStorage.getAllKeys()
  .then(async (keys) => {
    const legacy = keys.filter((key) => key.startsWith(LEGACY_PACK_PREFIX));
    if (!legacy.length) return;
    const moved: string[] = [];
    for (const [key, value] of await AsyncStorage.multiGet(legacy)) {
      if (value === null) continue;
      const cacheKey = key.slice(LEGACY_PACK_PREFIX.length);
      if (packStore.getString(cacheKey) === undefined) packStore.set(cacheKey, value);
      moved.push(key);
    }
    if (moved.length) await AsyncStorage.multiRemove(moved);
  })
  .catch(() => {});
const readPackCache = async (key: string): Promise<string | null> => {
  try {
    const value = packStore.getString(key);
    if (value !== undefined) return value;
  } catch {}
  try {
    const legacy = await AsyncStorage.getItem(LEGACY_PACK_PREFIX + key);
    if (legacy !== null) {
      try { packStore.set(key, legacy); } catch {}
      AsyncStorage.removeItem(LEGACY_PACK_PREFIX + key).catch(() => {});
    }
    return legacy;
  } catch {
    return null;
  }
};
const previousPackKeys = (key: string) => {
  const suffix = key.slice(key.indexOf(':'));
  return packStore.getAllKeys().filter(candidate => candidate !== key && candidate.endsWith(suffix));
};
const writePackCache = async (key: string, value: string) => {
  try {
    packStore.set(key, value);
    for (const previous of previousPackKeys(key)) packStore.delete(previous);
  } catch {}
};

const loadedPacks = new Set<string>();
// The same fact as loadedPacks, by language then group, for the check that
// runs on every t() call below (no key string to build there).
const loadedGroups = new Map<string, Set<string>>();
const markGroupLoaded = (lang: string, group: string) => {
  const groups = loadedGroups.get(lang);
  if (groups) groups.add(group);
  else loadedGroups.set(lang, new Set([group]));
};
const offlinePacks = new Set<string>();
const retryAfter = new Map<string, number>();
const pendingPacks = new Map<string, Promise<boolean>>();

function parseBundle(value: string | null | undefined): Record<string, unknown> | undefined {
  if (!value) return;
  try {
    const data = JSON.parse(value);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch { /* A corrupt entry can be fetched again. */ }
}

let newestPacks: Promise<string> | undefined;
/** The newest pack version riftn.com serves right now. */
function newestPackVersion(signal: AbortSignal): Promise<string> {
  newestPacks ??= (async () => {
    const response = await fetch(`${packOrigin}/locale-packs/mobile/current.json`, { signal });
    if (!response.ok) throw new Error(`Locale pack list unavailable (${response.status})`);
    const version = (await response.json())?.versions?.[0];
    if (typeof version !== 'string' || !/^[a-f0-9]{16}$/.test(version)) throw new Error('Invalid locale pack list');
    return version;
  })().catch(error => { newestPacks = undefined; throw error; });
  return newestPacks;
}

/** Not a failure on its own: the newest pack is fetched instead. */
class PackMovedOn extends Error {
  constructor() { super('Locale pack replaced by a newer one'); }
}

async function fetchPack(version: string, lang: string, group: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await fetch(`${packOrigin}/locale-packs/mobile/${version}/${lang}/${group}.json`, { signal });
  if (!response.ok) throw new Error(`Locale pack unavailable (${response.status})`);
  // A version the website no longer keeps is answered with its web page.
  if (response.headers?.get?.('content-type')?.includes('text/html')) throw new PackMovedOn();
  const data = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid locale pack');
  return data;
}

/** The strings this update changed since its packs were made, for one group. */
const updatedStrings = new Map<string, Record<string, unknown>>();
function packUpdatesFor(lang: string, group: string): Record<string, unknown> | undefined {
  let changed = updatedStrings.get(lang);
  if (!changed) {
    changed = parseBundle((packUpdates.languages as Record<string, string>)[lang]) || {};
    updatedStrings.set(lang, changed);
  }
  const groupsByKey = manifest.groups as Record<string, string>;
  const own = Object.entries(changed).filter(([key]) => groupsByKey[key] === group);
  return own.length ? Object.fromEntries(own) : undefined;
}

function applyPack(lang: string, group: string, key: string, bundle: Record<string, unknown>, current: boolean) {
  // Mark before emitting resource events, which can render consumers again.
  if (current) {
    loadedPacks.add(key);
    markGroupLoaded(lang, group);
    offlinePacks.delete(key);
  } else {
    offlinePacks.add(key);
  }
  // The pack was just parsed for this call, so i18next can keep it as is.
  i18n.addResourceBundle(lang, 'translation', bundle, true, current, { silent: false, skipCopy: true });
  const updated = packUpdatesFor(lang, group);
  if (updated) i18n.addResourceBundle(lang, 'translation', updated, true, true);
  fillMissingPluralForms(i18n, lang);
}

async function restorePack(lang: string, group: string): Promise<boolean> {
  const key = `${packVersion}:${lang}:${group}`;
  if (loadedPacks.has(key) || offlinePacks.has(key)) return true;
  const cached = parseBundle(await readPackCache(key));
  if (cached) {
    if (!loadedPacks.has(key)) applyPack(lang, group, key, cached, true);
    return true;
  }
  try {
    await migrateLegacyPacks;
    if (loadedPacks.has(key) || offlinePacks.has(key)) return true;
    for (const previous of [...previousPackKeys(key), ...previousPackKeys(`${packVersion}:${lang}:source`)]) {
      const bundle = parseBundle(packStore.getString(previous));
      if (!bundle) continue;
      applyPack(lang, group, key, bundle, false);
      return true;
    }
  } catch { /* Locale storage is unavailable. */ }
  return false;
}

async function loadPack(lang: string, group: string): Promise<boolean> {
  if (lang === 'en') return true;
  if (!manifest.languages.includes(lang)) return false;
  const key = `${packVersion}:${lang}:${group}`;
  if (loadedPacks.has(key)) return true;
  if ((retryAfter.get(key) || 0) > Date.now()) return offlinePacks.has(key);
  const inFlight = pendingPacks.get(key);
  if (inFlight) return offlinePacks.has(key) || inFlight;
  const cached = await restorePack(lang, group);
  if (loadedPacks.has(key)) return true;
  if ((retryAfter.get(key) || 0) > Date.now()) return cached;
  const existing = pendingPacks.get(key);
  if (existing) return cached || existing;
  const pending = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PACK_TIMEOUT_MS);
    const startedAt = Date.now();
    try {
      let data: Record<string, unknown>;
      let from = packVersion;
      try {
        data = await fetchPack(packVersion, lang, group, controller.signal);
      } catch (error) {
        if (!(error instanceof PackMovedOn)) reportPackFailure(lang, group, 'pack', error, startedAt);
        // The website has moved on to newer packs: almost everything in them
        // is right for this version too.
        from = await newestPackVersion(controller.signal);
        if (from === packVersion) throw error;
        data = await fetchPack(from, lang, group, controller.signal);
      }
      await writePackCache(`${from}:${lang}:${group}`, JSON.stringify(data));
      applyPack(lang, group, key, data, true);
      return true;
    } catch (error) {
      reportPackFailure(lang, group, 'newest', error, startedAt);
      retryAfter.set(key, Date.now() + 30_000);
      return offlinePacks.has(key);
    } finally {
      clearTimeout(timeout);
      pendingPacks.delete(key);
    }
  })();
  pendingPacks.set(key, pending);
  return cached || pending;
}
const requestedGroups = new Set<string>(['core']);
const groupForKey = (key: string) => {
  const dot = key.indexOf('.');
  return (manifest.groups as Record<string, string>)[dot < 0 ? key : key.slice(0, dot)];
};
i18n.use({
  type: 'postProcessor', name: 'featurePacks',
  // Runs after every t() call in the app, so it stays a couple of lookups.
  process(value: string, keys: string[], options: { defaultValue?: unknown; lng?: unknown }) {
    const group = groupForKey(keys[0] || '');
    if (group) {
      requestedGroups.add(group);
      const lang = typeof options.lng === 'string' ? options.lng : i18n.language || 'en';
      // Native already ships English and loadPack does nothing for it. Any
      // other language asks for its pack until that pack is in.
      if (lang !== 'en' && !loadedGroups.get(lang)?.has(group)) void loadPack(lang, group);
    }
    return value;
  },
});
i18n.use({
  type: 'postProcessor', name: 'oneCount',
  process(value: string, _keys: string[], options: { lng?: unknown }) {
    return sayOne(value, typeof options.lng === 'string' ? options.lng : i18n.language || 'en', options);
  },
});
// The navigator and account sync wait only for the local preference and
// cached core copy. Downloading new language packs never holds up startup.
let languageSettled = false;
let settle: () => void = () => {};
export const languageReady = new Promise<void>(resolve => {
  settle = () => { languageSettled = true; resolve(); };
});
export const isLanguageReady = () => languageSettled;

export function refreshActiveLanguage() {
  retryAfter.clear();
  for (const group of requestedGroups) void loadPack(i18n.language, group);
}

export async function loadLanguage(lang: string): Promise<boolean> {
  const groups = ['ar', 'es', 'fr', 'nl', 'tr'].includes(lang)
    ? [...new Set(Object.values(manifest.groups))]
    : [...requestedGroups];
  if (!await loadPack(lang, 'core')) return false;
  for (const group of groups) {
    if (group !== 'core') void loadPack(lang, group);
  }
  return true;
}
/**
 * Switch the app to `code` and remember it.
 *
 * Loads before persisting: a locale that fails to load must not be saved as
 * the preference, or every launch comes up in English. Returns whether the
 * layout direction changed, which only takes effect after a restart; the
 * caller decides when to reload.
 */
export async function chooseLanguage(code: string): Promise<{ ok: boolean; needsReload: boolean }> {
  try {
    const loaded = await loadLanguage(code);
    if (!loaded) return { ok: false, needsReload: false };
    await AsyncStorage.setItem(STORAGE_KEY, code);
    rememberLanguage(code);
    await i18n.changeLanguage(code);
    settle();
    return { ok: true, needsReload: applyLayoutDirection(code) };
  } catch {
    return { ok: false, needsReload: false };
  }
}

/**
 * Detect the best language from device locale, falling back to stored preference.
 */
export function detectLanguage(): string {
  const locales = Localization.getLocales?.() || [];
  const first = locales[0];
  return normalizeLanguageCode(first?.languageTag || first?.languageCode || 'en');
}

/** Read the local choice without loading a translation pack. */
export async function readPreferredLanguage(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved) return saved;
  } catch { /* Use the phone language if local storage is unavailable. */ }
  return detectLanguage();
}

/**
 * The language first-run setup starts on, when it differs from the phone's.
 *
 * A phone left in English (or in a language the app doesn't ship) in a
 * country with one main language starts setup on that country's language:
 * a phone in English in Türkiye opens setup in Turkish, with English one tap
 * away. A phone set to any other shipped language keeps it. Null means setup
 * stays on the phone's language.
 */
export function detectCountryLanguage(): string | null {
  const locales = Localization.getLocales?.() || [];
  const first = locales[0];
  const phone = normalizeLanguageCode(first?.languageTag || first?.languageCode || 'en');
  const phoneShipped = SUPPORTED_LANGUAGES.some((l) => l.code === phone);
  if (phoneShipped && phone !== 'en') return null;
  const region = locales[0]?.regionCode || locales.find((l) => l.regionCode)?.regionCode;
  const country = languageForCountry(region);
  if (!country || country === phone || !SUPPORTED_LANGUAGES.some((l) => l.code === country)) return null;
  return country;
}

/** Whether the reader has ever picked a language (in setup or Settings). */
export async function hasChosenLanguage(): Promise<boolean> {
  try {
    return !!(await AsyncStorage.getItem(STORAGE_KEY));
  } catch {
    return true;
  }
}

// Initialize with English bundled
i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
  },
  lng: 'en',
  fallbackLng: 'en',
  postProcess: ['featurePacks', 'oneCount'],
  react: { bindI18nStore: 'added' },
  interpolation: {
    escapeValue: false,
    // Every placeholder goes through the formatter below, so counters can be shortened.
    alwaysFormat: true,
  },
  compatibilityJSON: 'v4',
});

// Counters in copy ({{count}} listens, {{views}} views...) read short, 1.2K not
// 1200, the same as everywhere else in the app. Named formats ({{x, number}})
// still go to i18next's own formatter.
{
  const interpolator = (i18n.services as any)?.interpolator;
  const baseFormat = interpolator?.format;
  if (interpolator && typeof baseFormat === 'function') {
    interpolator.format = (value: unknown, format: string | undefined, lng: string | undefined, options: Record<string, unknown> | undefined) =>
      format ? baseFormat(value, format, lng, options) : shortenCounterPlaceholder(value, format, lng, options);
  }
}

// After the formatter above, so what is kept is the finished line.
rememberWords(i18n, (key, lang) => {
  const group = groupForKey(key);
  return lang === 'en' || !group || !!loadedGroups.get(lang)?.has(group);
});

applyDateLocale(i18n.language || 'en');
i18n.on('languageChanged', (code) => noteWork(`language ${code}`));
i18n.on('languageChanged', applyDateLocale);

// iPhone number pads have no return key, so every one of them gets a bar with
// this word on it that closes the keyboard (patches/react-native, TextInput).
const applyKeyboardDoneLabel = () => {
  (globalThis as { __keyboardDoneLabel?: string }).__keyboardDoneLabel = i18n.t('common.done');
};
applyKeyboardDoneLabel();
i18n.on('languageChanged', applyKeyboardDoneLabel);

// English needs one pass too: governance.proposalCount and postInfo.owner ship
// only an _other, so t(key, { count: 1 }) resolved to nothing.
fillMissingPluralForms(i18n, 'en');

// Restore the local choice before the first screen mounts.
(async () => {
  try {
    let saved: string | null | undefined = rememberedLanguage();
    if (!saved) {
      saved = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
      if (saved && !languageSettled) rememberLanguage(saved);
    }
    const preferred = normalizeLanguageCode(saved || detectLanguage());
    const target = SUPPORTED_LANGUAGES.some(({ code }) => code === preferred) ? preferred : 'en';
    // No saved copy of the pack (first launch, cleared storage, or an update
    // that moved packs): wait a moment for the download, so the first screen
    // opens in the reader's language instead of English then switching.
    if (target !== 'en' && !(await restorePack(target, 'core'))) {
      await Promise.race([loadPack(target, 'core').catch(() => false), new Promise((r) => setTimeout(r, 2500))]);
    }
    if (languageSettled) return; // An explicit choice made during startup wins.
    await i18n.changeLanguage(target);
    // No reload here: at boot that could loop. The next launch picks it up,
    // and the language picker reloads straight away.
    applyLayoutDirection(target);
    void loadPack(target, 'core');
  } finally {
    settle();
  }
})().catch(() => {});

export default i18n;
