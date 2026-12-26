/**
 * Languages I read
 * ================
 * Up to five languages the reader already reads. Posts, comments and chat lines
 * in them are left as written by auto-translate; the Translate control stays,
 * for the odd time a translation is wanted anyway.
 *
 * Same key and rules as riftn-web src/lib/read-languages.ts. MMKV (sync) like
 * the auto-translate switch, because the translate hook decides during render.
 */
import { storage } from './storage';

const KEY = 'riftn.translate.readLanguages';
export const MAX_READ_LANGUAGES = 5;
const listeners = new Set<() => void>();
let cached: string[] | null = null;

/** "el-GR" -> "el"; Traditional Chinese keeps its own code. */
export function baseLanguage(lang: string | null | undefined): string {
  const code = String(lang ?? '').toLowerCase().replace(/_/g, '-');
  if (/^zh-(hant|tw|hk|mo)(-|$)/.test(code)) return 'zh-tw';
  return code.split('-')[0];
}

function load(): string[] {
  if (cached) return cached;
  try {
    const raw = JSON.parse(storage.getString(KEY) || '[]');
    cached = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && !!x).slice(0, MAX_READ_LANGUAGES) : [];
  } catch {
    cached = [];
  }
  return cached;
}

function save(next: string[]): void {
  cached = next;
  try {
    storage.set(KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable; the list lasts for this session.
  }
  listeners.forEach((listener) => listener());
}

export function subscribeReadLanguages(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The list, oldest first. The same array until it changes (safe for useSyncExternalStore). */
export function getReadLanguages(): string[] {
  return load();
}

/** True when auto-translate should leave text in this language alone. */
export function isReadLanguage(lang: string | null | undefined): boolean {
  if (!lang || ['auto', 'und', 'unknown'].includes(lang)) return false;
  const code = baseLanguage(lang);
  return load().some((l) => baseLanguage(l) === code);
}

/** True when a language is the reader's own (base codes compared). */
export function isOwnLanguage(lang: string | null | undefined, readerLang: string): boolean {
  if (!lang || ['auto', 'und', 'unknown'].includes(lang)) return false;
  return baseLanguage(lang) === baseLanguage(readerLang);
}

/** Add a language. False when it is already there or the list is full. */
export function addReadLanguage(lang: string): boolean {
  const code = baseLanguage(lang);
  if (!code || isReadLanguage(code)) return false;
  const list = load();
  if (list.length >= MAX_READ_LANGUAGES) return false;
  save([...list, code]);
  return true;
}

export function removeReadLanguage(lang: string): void {
  const code = baseLanguage(lang);
  save(load().filter((l) => baseLanguage(l) !== code));
}

/** Tests only. */
export function resetReadLanguagesForTest(): void {
  cached = null;
}

const SCRIPTS: [RegExp, string][] = [
  [/[぀-ヿ]/, 'ja'],
  [/[一-鿿]/, 'zh'],
  [/[가-힯ᄀ-ᇿ]/, 'ko'],
  [/[Ѐ-ӿ]/, 'ru'],
  [/[؀-ۿ]/, 'ar'],
  [/[฀-๿]/, 'th'],
  [/[ऀ-ॿ]/, 'hi'],
  [/[֐-׿]/, 'he'],
  [/[Ͱ-Ͽ]/, 'el'],
];

/**
 * The language a line plainly reads as, judged on the device: its script, or
 * for Latin text the small words only one language uses. Null when it does not
 * say. Mirrors web guessTextLanguage (TranslatableText).
 */
export function guessTextLanguage(text: string): string | null {
  const letters = text.replace(/https?:\/\/\S+|[@#$]\S+/g, '').replace(/[^\p{L}]/gu, '');
  if (!letters) return null;
  const latin = (letters.match(/[A-Za-zÀ-ɏ]/g)?.length ?? 0) / letters.length;
  if (latin <= 0.7) {
    for (const [pattern, lang] of SCRIPTS) if (pattern.test(letters)) return lang;
    return null;
  }
  // Lazy so this module stays light for the jest suites that import it.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { chatLineLanguage } = require('./chat-language-hint') as typeof import('./chat-language-hint');
  return chatLineLanguage(text);
}
