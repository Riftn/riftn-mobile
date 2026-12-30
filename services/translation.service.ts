import { isSameWording } from '../libs/same-wording';
import { validArticleLines } from '../libs/article-translation';
import { NativeModules, Platform } from 'react-native';
import { createLogger } from '../libs/logger';
import i18n from '../i18n';
import { normalizeLanguageCode } from '../i18n/language-code';
import { storage } from '../libs/storage';
import { hasUnexpectedHan } from '../libs/translation-target-script';
import { awaitPrepared, TranslationCooldown } from '../libs/translation-cooldown';
import { chatLineMatchesLanguage } from '../libs/chat-language-hint';
import { supabase } from './supabase';
import { cdnImageSource } from '../libs/cdnImage';
import { translateCopy as _translateCopy } from '../i18n/copy';
import { aiConsentDeclinedMessage, hasAiConsent } from '../libs/ai-consent';
import { stripTranslatorNote } from '../libs/translator-note';

const log = createLogger('translation.service');

export interface TranslateRequest {
  text: string;
  targetLang: string;
  sourceLang?: string;
  /**
   * Only publicly visible content can use the public translation cache.
   */
  public?: boolean;
  purpose?: 'chat';
}

export interface TranslateOptions {
  /**
   * The text is public: a post, a comment on one, a bio. Leave unset for
   * anything private — the default is private on purpose, so a call site that
   * forgets is the safe kind of wrong.
   */
  isPublic?: boolean;
  /** Translate the supplied text as a standalone conversational message. */
  isChat?: boolean;
  /** Allow a deliberate chat tap to retry an unconfirmed cached reply. */
  manualChat?: boolean;
  /** A manual tap can retry an unchanged result without changing the request type. */
  retryUntranslated?: boolean;
  /** Article fragments must return one translated line per input line. */
  article?: boolean;
}

export interface TranslateResponse {
  translatedText: string;
  detectedLanguage?: {
    language: string;
    confidence: number;
  };
  /**
   * Set by the edge function when the text was already in the target language,
   * so the body comes back untouched. Callers must not present that as a
   * translation — see the no-op handling in hooks/useTranslation.
   */
  sameLanguage?: boolean;
}

/** Error from the translation endpoint. */
export interface TranslateError {
  error: string;
  status: number;
}

const MAX_CACHE = 200;

interface CacheEntry {
  translatedText: string;
  sourceLang: string | null;
  sameLanguage?: boolean;
}

/** Simple LRU cache backed by a Map (insertion order). */
const cache = new Map<string, CacheEntry>();

// Keyed on the whole text, not a 200-char prefix.
//
// Truncating was survivable while this cache died with the session: two posts
// sharing an opening paragraph would swap translations until the next launch.
// Now that entries are persisted, a collision outlives the app — and posts that
// share a long prefix are not hypothetical here, they are reposts and templated
// announcements. Web keys on the full text for the same reason.
function cacheKey(text: string, targetLang: string): string {
  return `${text}::${targetLang}`;
}

// A short chat message can never translate into a page of model instructions.
function isExpandedExample(source: string, output: string): boolean {
  const original = source.trim();
  return original.length <= 80 && !original.includes("\n") &&
    output.length > Math.max(160, original.length * 12) && output.includes("\n");
}

function getCached(key: string, text: string): CacheEntry | undefined {
  const stored = cache.get(key);
  // Older entries may still carry a model's note under the translation.
  const entry = stored && { ...stored, translatedText: stripTranslatorNote(text, stored.translatedText) };
  if (entry && isExpandedExample(text, entry.translatedText)) {
    cache.delete(key);
    schedulePersist();
    return undefined;
  }
  if (entry) {
    cache.delete(key);
    cache.set(key, entry);
  }
  return entry;
}

function setCache(key: string, entry: CacheEntry): void {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, entry);
  schedulePersist();
}

// ---------------------------------------------------------------------------
// Persistence
//
// Session-only caching was survivable when a translation cost one deliberate
// button press. Now that the feed translates itself, a cold start meant
// re-requesting every post on screen — free for the reader, but a paid call for
// us on anything the shared server cache has since evicted, and a visible
// re-flicker either way. Persisting makes a relaunch cost nothing.
//
// Older device caches can still hold segmented or otherwise rejected server
// responses. Refill from the updated endpoint after the app upgrades.
const TRANSLATION_STORE_KEY = 'dehub-translation-cache-v5';
const LEGACY_TRANSLATION_STORE_KEY = 'dehub-translation-cache-v4';

function loadPersistedTranslations(): void {
  try {
    storage.delete(LEGACY_TRANSLATION_STORE_KEY);
    const raw = storage.getString(TRANSLATION_STORE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as [string, CacheEntry][];
    if (!Array.isArray(entries)) return;
    // Oldest first, so the in-memory eviction order matches what was stored.
    for (const [key, value] of entries.slice(-MAX_CACHE)) {
      if (value && typeof value.translatedText === 'string') cache.set(key, value);
    }
  } catch {
    // A corrupt blob is not worth failing a launch over; the cache starts
    // empty and refills.
  }
}
loadPersistedTranslations();

// Writing on every hit would serialise the whole map per translated post during
// a scroll. Coalesce into one write per tick instead.
let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      storage.set(TRANSLATION_STORE_KEY, JSON.stringify(Array.from(cache.entries())));
    } catch {
      // Storage full or unavailable. The in-memory cache still works for this
      // session.
    }
  }, 1000);
}

// The same (text, language) pair is routinely asked for by more than one
// component at once — a repost shows the same body twice on one screen, and a
// card and its detail view mount together on navigation. Sharing the promise
// makes those one request instead of several identical ones landing on the edge
// function within a frame.
const inFlightRequests = new Map<string, Promise<TranslateResponse>>();
const translationCooldown = new TranslationCooldown();

/**
 * Pull the status and body out of a supabase-js function error.
 *
 * Reading the body consumes the response, so this is only ever called on a
 * failure, where nothing else will want it. Never throws: a diagnostic that can
 * fail is worse than one that returns nothing.
 */
async function describeFunctionError(
  error: unknown,
): Promise<{ status?: number; body?: string }> {
  const response = (error as { context?: unknown })?.context;
  if (!(response instanceof Response)) return {};
  const status = response.status;
  try {
    const body = (await response.clone().text()).slice(0, 300);
    return { status, body };
  } catch {
    return { status };
  }
}

function requestTranslation(
  text: string,
  targetLang: string,
  sourceLang: string,
  isPublic: boolean,
  isChat: boolean,
): Promise<TranslateResponse> {
  const key = `${cacheKey(text, targetLang)}-${isPublic ? 'p' : 'x'}${isChat ? '-chat' : ''}`;
  const existing = inFlightRequests.get(key);
  if (existing) return existing;

  const request = (async () => {
    translationCooldown.assertReady(key);
    const { data, error } = await awaitPrepared(() => supabase.functions.invoke('translate-text', {
      body: {
        text, targetLang, sourceLang,
        ...(isPublic && { public: true }),
        ...(isChat && { purpose: 'chat' }),
      } satisfies TranslateRequest,
    }));
    if (error) {
      await translationCooldown.observe(key, error);
      // `FunctionsHttpError` says only "returned a non-2xx status code", which
      // is the same sentence whether the function rejected the language, ran
      // out of budget, rate-limited the caller or fell over — four different
      // problems, one indistinguishable log. The response hangs off `context`;
      // read the status and body so the row names the branch that failed.
      const { status, body } = await describeFunctionError(error);
      log.error('translate-text failed:', error, { status, body, targetLang });
      throw new TranslationServiceError(
        body || error.message || 'Translation failed',
        status ?? 500,
      );
    }
    return (data ?? {}) as TranslateResponse;
  })();

  inFlightRequests.set(key, request);
  // Settled either way — a failure must not pin the key and make every later
  // attempt at this text replay the same rejection.
  request
    .catch(() => {})
    .then(() => {
      inFlightRequests.delete(key);
    });
  return request;
}

export function getDeviceLanguage(): string {
  try {
    let locale: string | undefined;
    if (Platform.OS === 'ios') {
      locale =
        NativeModules.SettingsManager?.settings?.AppleLocale ??
        NativeModules.SettingsManager?.settings?.AppleLanguages?.[0];
    } else {
      locale = NativeModules.I18nManager?.localeIdentifier;
    }
    if (locale) return normalizeLanguageCode(locale);
  } catch {
    // ignore
  }
  return 'en';
}

/**
 * The language translations should target: what the user picked in Settings
 * (persisted as `user-preferred-language` and applied to i18n), falling back to
 * the device locale only when no choice has been made.
 *
 * Never read the device locale on its own for this — a user running an
 * English phone with Riftn set to Turkish would get English "translations",
 * and posts already in English would be judged same-language and lose their
 * translate button entirely. Call this at use time, not at module scope: the
 * language can change mid-session from the Settings picker.
 */
export function getUserLanguage(): string {
  const chosen = i18n?.language;
  if (chosen) {
    const normalized = normalizeLanguageCode(chosen);
    if (normalized) return normalized;
  }
  return getDeviceLanguage();
}

export interface TranslateTextResult {
  translatedText: string;
  sourceLang: string | null;
  /**
   * True when nothing was translated because the text was already in the
   * target language — either the server said so, or it handed the body back
   * unchanged. Distinct from a failure: the answer is correct and final.
   */
  sameLanguage: boolean;
  /**
   * Came back unchanged without evidence that it is in the target language.
   */
  untranslated?: boolean;
}

function looksUntranslated(sameLanguage: boolean, detected: string | null, targetLang: string): boolean {
  if (!sameLanguage) return false;
  const code = normalizeLanguageCode(detected || '');
  return !code || code === 'auto' || code === 'und' || code !== normalizeLanguageCode(targetLang);
}

function answerKey(text: string, targetLang: string, { isPublic, isChat, article }: TranslateOptions): string {
  const purpose = article ? 'article' : isChat ? 'chat' : '';
  return cacheKey(text, purpose ? `${targetLang}::${purpose}-${isPublic ? 'public' : 'private'}` : targetLang);
}

/** True when the phone already holds the answer, so asking sends nothing. */
export function hasTranslation(text: string, targetLang: string, options: TranslateOptions = {}): boolean {
  return !!getCached(answerKey(text, targetLang, options), text);
}

export async function translateText(
  text: string,
  targetLang: string,
  sourceLang: string = 'auto',
  { isPublic = false, isChat = false, manualChat = false, retryUntranslated = manualChat, article = false }: TranslateOptions = {},
): Promise<TranslateTextResult> {
  if (!text || text.trim().length < 1) {
    return { translatedText: text, sourceLang: null, sameLanguage: true };
  }
  // Callers the user tapped ask first (ensureAiConsent); this only stops
  // anything that didn't from sending.
  if (!hasAiConsent()) throw new TranslationServiceError(aiConsentDeclinedMessage(), 403);

  // A provider can rephrase the original even when it detects the target language.
  const matchesTarget = (source: string | null) =>
    !!source && normalizeLanguageCode(source) === normalizeLanguageCode(targetLang);

  const resolvedSource = (source: string | null): string | null => {
    if (!manualChat || (source && !['auto', 'und', 'unknown'].includes(normalizeLanguageCode(source)))) return source;
    return chatLineMatchesLanguage(text, targetLang) ? targetLang : source;
  };

  const key = answerKey(text, targetLang, { isPublic, isChat, article });
  const cached = getCached(key, text);
  if (cached) {
    const cachedSame = matchesTarget(cached.sourceLang) || !!cached.sameLanguage || isSameWording(text, cached.translatedText, targetLang);
    const source = cachedSame ? resolvedSource(cached.sourceLang) : cached.sourceLang;
    const untranslated = looksUntranslated(cachedSame, source, targetLang);
    if (!hasUnexpectedHan(text, cached.translatedText, targetLang) && (!retryUntranslated || !untranslated)) {
      log.debug('Cache hit for translation');
      return {
        translatedText: cachedSame ? text : cached.translatedText,
        sourceLang: source,
        sameLanguage: cachedSame,
        ...(untranslated ? { untranslated: true } : {}),
      };
    }
    cache.delete(key);
    schedulePersist();
  }

  log.debug('Translating text', { targetLang, sourceLang, length: text.length });

  const response = await requestTranslation(text, targetLang, sourceLang, isPublic, isChat);
  // Never show a model's note about the translation as the author's words.
  const data = response && typeof response.translatedText === 'string'
    ? { ...response, translatedText: stripTranslatorNote(text, response.translatedText) }
    : response;

  if (!data?.translatedText || (article && !validArticleLines(text, data.translatedText))
    || isExpandedExample(text, data.translatedText)
    || hasUnexpectedHan(text, data.translatedText, targetLang)) {
    throw new TranslationServiceError('Translation unavailable', 500);
  }

  const detectedLang = data.detectedLanguage?.language ?? null;
  const sameLanguage = data.sameLanguage === true || matchesTarget(detectedLang) || isSameWording(text, data.translatedText, targetLang);
  const translatedText = sameLanguage ? text : data.translatedText;
  const source = sameLanguage ? resolvedSource(detectedLang) : detectedLang;
  const untranslated = data.sameLanguage !== true && looksUntranslated(sameLanguage, source, targetLang);

  // Keep a settled answer. An unconfirmed echo should allow a fresh tap.
  if (!retryUntranslated || !untranslated) {
    setCache(key, {
      translatedText,
      sourceLang: data.sameLanguage === true ? targetLang : source,
      sameLanguage,
    });
  }

  return {
    translatedText,
    sourceLang: source,
    sameLanguage,
    ...(untranslated ? { untranslated: true } : {}),
  };
}

export interface ImageTranslateResponse {
  extractedText: string;
  translatedText: string;
  sourceLang: string;
  hasText: boolean;
}

export async function translateImage(
  imageUrl: string,
  targetLang: string,
): Promise<ImageTranslateResponse> {
  if (!hasAiConsent()) throw new TranslationServiceError(aiConsentDeclinedMessage(), 403);
  // The uploaded picture, not the resized copy the feed shows: the reader
  // behind the translation cannot open resized links and answered with an
  // error for every feed photo.
  const { data, error } = await supabase.functions.invoke('translate-image', {
    body: { imageUrl: cdnImageSource(imageUrl), targetLang },
  });

  if (error) {
    log.error('translate-image failed:', error);
    // The raw reply ("Edge Function returned a non-2xx status code") means nothing to a reader.
    throw new TranslationServiceError(_translateCopy("copy.f99f7b6a0421", { defaultValue: "Image translation failed" }), 500);
  }

  if (data?.error) {
    throw new TranslationServiceError(_translateCopy("copy.f99f7b6a0421", { defaultValue: "Image translation failed" }), 500);
  }

  return {
    extractedText: data.extractedText || '',
    translatedText: data.translatedText || '',
    sourceLang: data.sourceLang || '',
    hasText: data.hasText ?? false,
  };
}

export class TranslationServiceError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'TranslationServiceError';
    this.status = status;
  }
}

export const SUPPORTED_LANGUAGES: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  ru: 'Russian',
  tr: 'Turkish',
  id: 'Indonesian',
  pl: 'Polish',
  uk: 'Ukrainian',
  tl: 'Tagalog',
  ar: 'Arabic',
  hi: 'Hindi',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese',
  th: 'Thai',
  vi: 'Vietnamese',
  ms: 'Malay',
  nl: 'Dutch',
  ro: 'Romanian',
  sw: 'Swahili',
  pcm: 'Nigerian Pidgin',
  arz: 'Egyptian Arabic',
  ary: 'Moroccan Arabic',
  ha: 'Hausa',
};
