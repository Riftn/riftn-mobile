/**
 * The language a person writes to you in, learned from their own lines.
 *
 * Chat auto-translate only changes a short Latin line when the line's own
 * words say which language it is ("bom dia galera"). Most chat lines are too
 * short for that: someone sends "Merhaba, nasılsın?" and then "ne zaman
 * geliyorsun", and only the first one turned into English. Once one of
 * their lines shows the language, the rest of their lines are read the same
 * way, so a burst of messages translates together.
 *
 * Kept for this visit only, per sender, and only for languages other than
 * the reader's. Kept in step with riftn-web src/lib/chat-speaker-language.ts.
 */
import { baseLanguage } from './read-languages';

const languages = new Map<string, string>();
const listeners = new Set<() => void>();
let version = 0;

const unknown = (lang: string | null | undefined) => !lang || ['auto', 'und', 'unknown'].includes(lang);

/** Remember what a sender writes in. A later line in another language replaces it. */
export function noteSpeakerLanguage(speaker: string | null | undefined, lang: string | null | undefined): void {
  if (!speaker || unknown(lang)) return;
  const key = speaker.toLowerCase();
  const code = baseLanguage(lang);
  if (languages.get(key) === code) return;
  languages.set(key, code);
  version += 1;
  listeners.forEach((fn) => fn());
}

/** What this sender has been writing in, or null when none of their lines said. */
export function speakerLanguage(speaker: string | null | undefined): string | null {
  return speaker ? languages.get(speaker.toLowerCase()) ?? null : null;
}

/** For useSyncExternalStore: changes whenever any sender's language is learned. */
export function speakerLanguagesVersion(): number {
  return version;
}

export function subscribeSpeakerLanguages(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Tests only. */
export function __resetSpeakerLanguages(): void {
  languages.clear();
  version = 0;
}
