/**
 * Whether a "translation" is only the author's own words again.
 *
 * The translator is asked about every line whose language the device can't
 * tell, and for one already in the reader's language it often answers with the
 * same sentence tidied up: a comma, a capital, "correct" for "right". Showing
 * that as a translation rewrites the author in their own language.
 */

import { chatLineLanguage } from './chat-language-hint';

/** English readers: this share of the words kept means it was English already. */
const KEPT_WORDS = 0.7;
/** Little words an English tidy-up adds or drops. */
const ARTICLES = new Set(['a', 'an', 'the']);

function words(value: string): string[] {
  return value
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[@#$]\S+/g, ' ')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => /\p{L}/u.test(word));
}

export function isSameWording(original: string, translated: string, targetLang: string): boolean {
  if (original.trim() === translated.trim()) return true;
  // Asked for English and answered in another language: the author's own words
  // are the better thing to show.
  if (/^en\b/i.test(targetLang)) {
    const came = chatLineLanguage(translated);
    if (came && came !== 'en') return true;
  }
  const before = words(original);
  const after = words(translated);
  if (!before.length || !after.length) return false;
  // The same letters in the same order: only spacing, capitals or marks moved.
  if (before.join('') === after.join('')) return true;

  // Closely related languages share too many words for the looser test.
  if (targetLang.toLowerCase().split(/[-_]/)[0] !== 'en') return false;
  const source = before.filter((word) => !ARTICLES.has(word));
  const result = after.filter((word) => !ARTICLES.has(word));
  if (source.length < 4 || result.length < 4) return false;
  const left = new Map<string, number>();
  for (const word of source) left.set(word, (left.get(word) ?? 0) + 1);
  let kept = 0;
  for (const word of result) {
    const count = left.get(word) ?? 0;
    if (count > 0) { kept++; left.set(word, count - 1); }
  }
  return kept / Math.max(source.length, result.length) >= KEPT_WORDS;
}
