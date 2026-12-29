/**
 * Languages a chat line can be translated into ("Translate to…" in the
 * message menu), with the ones you are most likely to want first.
 *
 * Every language Riftn itself comes in, which is also every language the
 * translator has a name for. Your last picks are remembered on this device
 * (same key as web). Kept in step with riftn-web src/lib/translate-targets.ts.
 */
import { baseLanguage } from './read-languages';
import { storage } from './storage';

export const RECENT_TARGETS_KEY = 'riftn.translate.recentTargets';
const MAX_RECENT = 4;
const MAX_SUGGESTED = 6;
/** Picked often enough on Riftn to fill the suggestions when you have no picks yet. */
const POPULAR = ['en', 'es', 'tr', 'ar', 'fr', 'pt', 'zh', 'hi', 'ru', 'de'];

export interface LanguageEntry {
  code: string;
  name: string;
  nativeName: string;
}

export interface TargetLanguage {
  code: string;
  /** The name in the reader's language where the phone can say it, else English. */
  name: string;
  /** The name in that language itself ("Türkçe"). */
  nativeName: string;
  /** Short mark for the badge: "TR", "ZH". */
  mark: string;
}

function displayNames(readerLang: string): { of: (code: string) => string | undefined } | null {
  try {
    const Names = (Intl as unknown as { DisplayNames?: new (l: string[], o: object) => { of: (c: string) => string | undefined } }).DisplayNames;
    return Names ? new Names([readerLang.replace('_', '-'), 'en'], { type: 'language', fallback: 'none' }) : null;
  } catch {
    return null;
  }
}

function capitalise(name: string, lang: string): string {
  try { return name.charAt(0).toLocaleUpperCase(lang.replace('_', '-')) + name.slice(1); } catch { return name; }
}

/** Every target, named in the reader's language when the phone knows it, sorted by that name. */
export function targetLanguages(all: readonly LanguageEntry[], readerLang: string): TargetLanguage[] {
  const names = displayNames(readerLang);
  const list = all.map((l) => {
    let name: string | undefined;
    try { name = names?.of(l.code === 'zh_tw' ? 'zh-Hant' : l.code === 'zh' ? 'zh-Hans' : l.code) ?? undefined; } catch { name = undefined; }
    return {
      code: l.code,
      name: name && name !== l.code ? capitalise(name, readerLang) : l.name,
      nativeName: l.nativeName,
      mark: baseLanguage(l.code).slice(0, 3).toUpperCase(),
    };
  });
  // One collator for the whole sort: localeCompare sets up its own on every
  // call, which held a slow phone up for a second.
  let compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  try { compare = new Intl.Collator(readerLang.replace('_', '-')).compare; } catch { /* no Intl: plain order */ }
  return list.sort((a, b) => compare(a.name, b.name));
}

export function readRecentTargets(known?: ReadonlySet<string>): string[] {
  try {
    const raw = JSON.parse(storage.getString(RECENT_TARGETS_KEY) || '[]');
    return Array.isArray(raw)
      ? raw.filter((c): c is string => typeof c === 'string' && (!known || known.has(c))).slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

export function pushRecentTarget(code: string): void {
  if (!code) return;
  try {
    const next = [code, ...readRecentTargets().filter((c) => c !== code)].slice(0, MAX_RECENT);
    storage.set(RECENT_TARGETS_KEY, JSON.stringify(next));
  } catch { /* storage unavailable: the pick still works this time */ }
}

/**
 * The short list on top: your language, your recent picks, the language you
 * translate your own messages into, then the most used ones.
 */
export function suggestedTargets(known: ReadonlySet<string>, readerLang: string, extra: Array<string | null | undefined> = []): string[] {
  const order = [readerLang, ...readRecentTargets(known), ...extra, ...POPULAR];
  const out: string[] = [];
  for (const raw of order) {
    if (!raw) continue;
    const code = known.has(raw) ? raw : known.has(baseLanguage(raw)) ? baseLanguage(raw) : null;
    if (code && !out.includes(code)) out.push(code);
    if (out.length >= MAX_SUGGESTED) break;
  }
  return out;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Matches on the shown name, the native name, the English name or the code. */
export function searchTargets(list: TargetLanguage[], all: readonly LanguageEntry[], query: string): TargetLanguage[] {
  const q = fold(query.trim());
  if (!q) return list;
  const english = new Map(all.map((l) => [l.code, l.name]));
  const starts: TargetLanguage[] = [];
  const contains: TargetLanguage[] = [];
  for (const lang of list) {
    const fields = [lang.name, lang.nativeName, english.get(lang.code) ?? '', lang.code].map(fold);
    if (fields.some((f) => f.startsWith(q))) starts.push(lang);
    else if (fields.some((f) => f.includes(q))) contains.push(lang);
  }
  return [...starts, ...contains];
}
