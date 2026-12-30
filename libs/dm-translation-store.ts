import { useCallback, useSyncExternalStore } from 'react';
import { guessTextLanguage, isOwnLanguage, isReadLanguage, subscribeReadLanguages } from './read-languages';
import i18n from 'i18next';
import { hasTranslation, translateText, getUserLanguage } from '../services/translation.service';
import { parseMomentReply } from './moment-reply';
import { toastError, toastSuccess } from './toast';
import { ensureAiConsent, hasAiConsent } from './ai-consent';
import { chatLineIsForeign } from './chat-language-hint';
import { takeAutoTranslateSlot } from './auto-translate-budget';
import { chatLineMatchesLanguage } from './chat-language-hint';
import { noteSpeakerLanguage, speakerLanguage } from './chat-speaker-language';
import { pushRecentTarget } from './translate-targets';
import { keepsOriginal, noteOriginalFlip } from './dm-original-hold';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Translate for direct messages. The menu (held message) starts it and the
 * bubble shows the result, so the state lives here, keyed by message id.
 *
 * Messages you receive also translate themselves (autoTranslateDm), on the
 * same rules as live chat, once the Auto-translate setting and AI permission
 * allow it. Either way the text goes out as private (isPublic false), so it
 * never reaches a provider that trains on its input.
 */
export type DmTranslation =
  | { status: 'loading'; to?: string }
  | { status: 'shown'; text: string; lang?: string; to?: string }
  | { status: 'hidden'; text: string; lang?: string; to?: string };

const entries = new Map<string, DmTranslation>();
const knownLang = (lang?: string | null): lang is string => !!lang && !['auto', 'und', 'unknown'].includes(lang);
// Messages auto-translate has already looked at, so it asks once per message.
const autoTried = new Set<string>();
const listeners = new Map<string, Set<() => void>>();

function set(id: string, next: DmTranslation | undefined) {
  if (next) entries.set(id, next);
  else entries.delete(id);
  listeners.get(id)?.forEach((fn) => fn());
}

// Who wrote a received line in a private chat, for keeping their originals.
const speakers = new Map<string, string>();

export function rememberDmSpeaker(id: string, speaker: string | null | undefined): void {
  if (speaker) speakers.set(id, speaker.toLowerCase());
}

/** The reader flipped a line by hand; the second time, everything this person wrote follows. */
function flipped(id: string, to: 'original' | 'translation'): void {
  const who = speakers.get(id);
  const change = noteOriginalFlip(who, to);
  if (!change) return;
  for (const [other, entry] of entries) {
    if (speakers.get(other) !== who || entry.status === 'loading' || entry.to) continue;
    set(other, { ...entry, status: change === 'held' ? 'hidden' : 'shown' });
  }
  toastSuccess(change === 'held'
    ? i18n.t('autoTranslate.chatHeld')
    : i18n.t('autoTranslate.chatReleased'));
}

export function dmTranslatableText(content?: string | null): string {
  return parseMomentReply(content)?.text ?? content ?? '';
}

function dmTranslationProse(text: string): string {
  return text.replace(/(?:https?:\/\/|www\.)[^\s<>]+|[@#$][\p{L}\p{M}\p{N}_]+(?:[.-][\p{L}\p{M}\p{N}_]+)*/giu, ' ');
}

/** Has at least a few letters, so emoji-only or link-only messages get no Translate. */
export function canTranslateDm(content?: string | null): boolean {
  return dmTranslationProse(dmTranslatableText(content)).replace(/[^\p{L}]/gu, '').length >= 2;
}

/** Plainly already in the reader's own language: the hold menu offers no Translate for it. */
export function dmLineInReaderLanguage(content?: string | null): boolean {
  return isOwnLanguage(guessTextLanguage(dmTranslationProse(dmTranslatableText(content))), getUserLanguage());
}

export function getDmTranslation(id: string): DmTranslation | undefined {
  return entries.get(id);
}

export function useDmTranslation(id: string | undefined): DmTranslation | undefined {
  const subscribe = useCallback((fn: () => void) => {
    if (!id) return () => {};
    let bucket = listeners.get(id);
    if (!bucket) listeners.set(id, (bucket = new Set()));
    bucket.add(fn);
    return () => { bucket!.delete(fn); };
  }, [id]);
  return useSyncExternalStore(subscribe, () => (id ? entries.get(id) : undefined));
}

/**
 * A line sent with "Send in their language" carries both versions, so its
 * "translation" is the other version and flipping needs no translator call.
 * Seeds the store quietly (it runs while the bubble renders) and keeps the
 * reader's current side when an edit changes the text.
 */
export function primeDmPair(id: string, other: string): void {
  const cur = entries.get(id);
  autoTried.add(id);
  if (cur && cur.status !== 'loading' && cur.text === other) return;
  entries.set(id, { status: cur?.status === 'shown' ? 'shown' : 'hidden', text: other });
}

/** Translate, or flip between the translation and the original. */
export async function toggleDmTranslation(id: string, content?: string | null): Promise<void> {
  const current = entries.get(id);
  if (current?.status === 'loading') return;
  // A "Translate to…" result: Original puts the line back as written.
  if (current?.to) return set(id, undefined);
  if (current?.status === 'shown') {
    set(id, { ...current, status: 'hidden' });
    return flipped(id, 'original');
  }
  if (current?.status === 'hidden') {
    set(id, { ...current, status: 'shown' });
    return flipped(id, 'translation');
  }

  const text = dmTranslatableText(content);
  if (!dmTranslationProse(text).trim()) return;
  if (!hasAiConsent() && !(await ensureAiConsent())) return;
  set(id, { status: 'loading' });
  try {
    const result = await translateText(text, getUserLanguage(), 'auto', { isChat: true, manualChat: true });
    if (result.sameLanguage || !result.translatedText?.trim()) {
      set(id, undefined);
      if (result.untranslated) toastError(i18n.t('copy.noTranslationFound', { defaultValue: "Couldn't translate this one. It may be slang or a name." }));
      else toastSuccess(i18n.t('copy.caac88c81c38', { defaultValue: 'Already in your language' }));
      return;
    }
    set(id, { status: 'shown', text: result.translatedText, ...(knownLang(result.sourceLang) && { lang: result.sourceLang }) });
    flipped(id, 'translation');
  } catch {
    set(id, undefined);
    toastError(i18n.t('copy.b9725da1e57f', { defaultValue: 'Translation failed. Try again.' }));
  }
}

/** The chat composer's Translate language (hooks/useComposeTranslate, same key as web). */
const COMPOSE_LANG_KEY = 'riftn.chat.translateTo';

async function composeLanguage(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(COMPOSE_LANG_KEY)) || 'en';
  } catch {
    return 'en';
  }
}

/**
 * Translate on a line you sent yourself. Only you see it; nothing is sent.
 * It goes into your app language, or, when the line is already in that,
 * into the language you translate to in the chat composer.
 */
export async function translateOwnDm(id: string, content?: string | null): Promise<void> {
  const current = entries.get(id);
  if (current?.status === 'loading') return;
  if (current?.to) return set(id, undefined);
  if (current?.status === 'shown') return set(id, { ...current, status: 'hidden' });
  if (current?.status === 'hidden') return set(id, { ...current, status: 'shown' });

  const text = dmTranslatableText(content);
  if (!dmTranslationProse(text).trim()) return;
  if (!hasAiConsent() && !(await ensureAiConsent())) return;
  set(id, { status: 'loading' });
  try {
    const mine = getUserLanguage();
    let result = await translateText(text, mine, 'auto', { isChat: true, manualChat: true });
    const same = (r: typeof result) =>
      r.sameLanguage || !r.translatedText?.trim() || r.translatedText.trim().toLowerCase() === text.toLowerCase();
    if (same(result) && !result.untranslated) {
      const other = await composeLanguage();
      if (other && other !== mine) result = await translateText(text, other, 'auto', { isChat: true, manualChat: true });
    }
    if (same(result)) {
      set(id, undefined);
      if (result.untranslated) toastError(i18n.t('copy.noTranslationFound', { defaultValue: "Couldn't translate this one. It may be slang or a name." }));
      else toastSuccess(i18n.t('copy.caac88c81c38', { defaultValue: 'Already in your language' }));
      return;
    }
    set(id, { status: 'shown', text: result.translatedText! });
  } catch {
    set(id, undefined);
    toastError(i18n.t('copy.b9725da1e57f', { defaultValue: 'Translation failed. Try again.' }));
  }
}

/**
 * "Translate to…": any line, yours or theirs, into the language picked in the
 * sheet. Private like the rest; replaces whatever translation was showing.
 * `languageLabel` names the language for the "Already in …" note.
 */
export async function translateDmTo(
  id: string,
  content: string | null | undefined,
  lang: string,
  languageLabel: (code: string) => string,
): Promise<void> {
  const current = entries.get(id);
  if (current?.status === 'loading') return;
  const text = dmTranslatableText(content);
  if (!dmTranslationProse(text).trim()) return;
  pushRecentTarget(lang);
  if (current?.to === lang && current.status !== 'shown') return set(id, { ...current, status: 'shown' });
  if (current?.to === lang) return;
  if (!hasAiConsent() && !(await ensureAiConsent())) return;
  autoTried.add(id);
  set(id, { status: 'loading', to: lang });
  try {
    const result = await translateText(text, lang, 'auto', { isChat: true, manualChat: true });
    const out = result.translatedText?.trim();
    if (result.sameLanguage || !out || out.toLowerCase() === text.trim().toLowerCase()) {
      // Put back what was showing before, if anything.
      set(id, current);
      if (result.untranslated) toastError(i18n.t('copy.noTranslationFound', { defaultValue: "Couldn't translate this one. It may be slang or a name." }));
      else toastSuccess(i18n.t('dmTranslateTo.already', { defaultValue: 'Already in {{language}}', language: languageLabel(lang) }));
      return;
    }
    set(id, { status: 'shown', text: out, to: lang, ...(knownLang(result.sourceLang) && { lang: result.sourceLang }) });
  } catch {
    set(id, current);
    toastError(i18n.t('copy.b9725da1e57f', { defaultValue: 'Translation failed. Try again.' }));
  }
}

const MIN_AUTO_LETTERS = 4;

/**
 * Whether a received message should translate itself. The live chat rule:
 * a script that names itself (Arabic, Cyrillic, kana...) once it has a few
 * letters, and a Latin line only when its own words say it is in another
 * language ("bom dia galera"). Slang and names stay as typed.
 */
export function shouldAutoTranslateDm(content: string | null | undefined, readerLang: string, speaker?: string | null): boolean {
  const text = dmTranslationProse(dmTranslatableText(content)).replace(/\s+/g, ' ').trim();
  const letters = text.replace(/[^\p{L}]/gu, '');
  if (letters.length < MIN_AUTO_LETTERS) return false;
  if (/^[\p{Script=Latin}]*$/u.test(letters)) {
    return chatLineIsForeign(text, readerLang) || followsSpeakerLanguage(text, speakerLanguage(speaker), readerLang);
  }
  return true;
}

/**
 * A short line from someone whose other lines showed they write in another
 * language goes with them (two lines in a row both translate, not just the
 * one long enough to tell), unless it plainly reads as the reader's own.
 */
export function followsSpeakerLanguage(text: string, speakerLang: string | null, readerLang: string): boolean {
  if (!speakerLang || isOwnLanguage(speakerLang, readerLang)) return false;
  if (isOwnLanguage(guessTextLanguage(text), readerLang)) return false;
  return !chatLineMatchesLanguage(text, readerLang);
}

/** A received line whose own words name a language tells us what its sender writes in. */
export function noteDmSpeaker(speaker: string | null | undefined, content: string | null | undefined, readerLang: string): void {
  if (!speaker) return;
  const guess = guessTextLanguage(dmTranslationProse(dmTranslatableText(content)));
  if (guess && !isOwnLanguage(guess, readerLang)) noteSpeakerLanguage(speaker, guess);
}

/**
 * Translate a received message without being asked: no toasts, nothing shown
 * unless the text actually changed, and never again for the same message (so
 * "Show original" sticks).
 */
export async function autoTranslateDm(id: string, content?: string | null, speaker?: string | null): Promise<void> {
  if (autoTried.has(id) || entries.has(id)) return;
  if (!hasAiConsent()) return;
  const text = dmTranslatableText(content);
  if (!dmTranslationProse(text).trim()) return;
  // "Languages I read": stays as written, Translate still works on demand.
  if (isReadLanguage(guessTextLanguage(text))) return;
  // Over this hour's budget: leave it untried so it can translate later.
  if (!hasTranslation(text, getUserLanguage(), { isChat: true }) && !takeAutoTranslateSlot(Date.now(), true)) return;
  autoTried.add(id);
  // No 'loading' state: an unasked-for translation shows nothing until it lands.
  try {
    const result = await translateText(text, getUserLanguage(), 'auto', { isChat: true });
    if (result.sameLanguage || !result.translatedText?.trim() || result.translatedText.trim() === text) return;
    // The reader may have pressed Translate meanwhile; their answer stands.
    if (entries.has(id)) return;
    const lang = knownLang(result.sourceLang) ? result.sourceLang : undefined;
    if (lang && !isOwnLanguage(lang, getUserLanguage())) noteSpeakerLanguage(speaker, lang);
    // A language on "Languages I read" is kept ready but not shown, and so is
    // someone whose originals the reader chose to keep meanwhile.
    set(id, { status: isReadLanguage(lang) || keepsOriginal(speakers.get(id)) ? 'hidden' : 'shown', text: result.translatedText, ...(lang && { lang }) });
  } catch {
    // Quiet: the Translate option in the hold menu is still there.
  }
}

/** At most this many follow-on translations in flight from one tap (web's TRANSLATE_UP_CONCURRENCY). */
const TRANSLATE_ABOVE_CONCURRENCY = 3;
/** The most earlier messages one tap asks for, so a long chat never fires hundreds of requests. */
const TRANSLATE_ABOVE_LIMIT = 100;

/** One earlier message, translated without a spinner or toast; a failure leaves it as typed. */
async function translateDmQuietly(id: string, content?: string | null): Promise<void> {
  if (entries.has(id)) return;
  const text = dmTranslatableText(content);
  if (!dmTranslationProse(text).trim()) return;
  try {
    const result = await translateText(text, getUserLanguage(), 'auto', { isChat: true });
    if (result.sameLanguage || !result.translatedText?.trim() || result.translatedText.trim() === text) return;
    // The reader may have translated it themselves meanwhile; their answer stands.
    if (entries.has(id)) return;
    set(id, { status: 'shown', text: result.translatedText });
  } catch {
    // Quiet: Translate in the hold menu is still there for this one.
  }
}

/**
 * "Translate" on one message translates every message above it too, the same
 * as web (hooks/use-translate-up). The tapped message goes straight away with
 * its usual spinner and toasts; the earlier ones follow quietly, nearest
 * first, a few at a time. `earlier` is the other person's messages sent before
 * the tapped one, in any order.
 */
export async function translateDmAndAbove(
  id: string,
  content: string | null | undefined,
  earlier: ReadonlyArray<{ id: string; content?: string | null; at: number }>,
): Promise<void> {
  if (!hasAiConsent() && !(await ensureAiConsent())) return;
  const tapped = toggleDmTranslation(id, content);
  const queue = earlier
    .filter((line) => line.id && line.id !== id && !entries.has(line.id) && canTranslateDm(line.content))
    .sort((a, b) => b.at - a.at)
    .slice(0, TRANSLATE_ABOVE_LIMIT);
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await translateDmQuietly(next.id, next.content);
    }
  };
  await Promise.all([tapped, ...Array.from({ length: TRANSLATE_ABOVE_CONCURRENCY }, worker)]);
}

/** Tests only. */
export function __resetDmTranslations() {
  autoTried.clear();
  speakers.clear();
  entries.clear();
  listeners.clear();
}

// "Don't translate <language>" (or the settings list) took a language: chat
// lines on screen in it go back to the original at once.
subscribeReadLanguages(() => {
  for (const [id, entry] of entries) {
    if (entry.status === 'shown' && isReadLanguage(entry.lang)) set(id, { ...entry, status: 'hidden' });
  }
});
