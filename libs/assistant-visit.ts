import { readDraft, writeDraft } from './draft-cache';

/**
 * The Assistant keeps the conversation while somebody is around, and opens on
 * its start page again after the app was closed or after a day away.
 * The conversation itself stays in the history.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
/** In memory on purpose: closing the app forgets it. */
const seen = new Map<string, number>();
const lastSeen = (key: string) => seen.get(key) ?? 0;
const markSeen = (key: string, now: number) => { seen.set(key, now); };

/** True once per visit: the first look at this account's Assistant, or the first one after a day. */
export function isNewVisit(key: string, now = Date.now()): boolean {
  const last = lastSeen(key);
  markSeen(key, now);
  return !last || now - last > DAY_MS;
}

export const newDraftId = () => `new:${Date.now()}:${Math.random().toString(36).slice(2)}`;

/** Before anything reads it: a new visit starts without the last conversation. Unsent words on the start page stay. */
export function openOnStartPage(key: string): void {
  if (!isNewVisit(key)) return;
  try {
    const saved = JSON.parse(readDraft(key))?.value;
    if (saved?.id) writeDraft(key, JSON.stringify({ value: { ...saved, id: null, draft: newDraftId() } }));
  } catch { /* nothing saved yet */ }
}

export const __forgetVisitsForTests = () => seen.clear();
