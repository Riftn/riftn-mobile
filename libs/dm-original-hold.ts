/**
 * Private chats: keep one person's messages as they wrote them.
 *
 * Going back to the original twice says the translation is not wanted for this
 * person, so their lines stay as written, new ones too. Translating two of
 * them again brings the automatic translation back.
 *
 * Kept per person on this device. Mirrors riftn-web src/lib/dm-original-hold.ts.
 */
import { storage } from './storage';

const KEY = 'riftn.dm.keepOriginal';
const TAPS = 2;

const listeners = new Set<() => void>();
const taps = new Map<string, number>();
let held: Set<string> | null = null;

function load(): Set<string> {
  if (held) return held;
  try {
    const saved: unknown = JSON.parse(storage.getString(KEY) || '[]');
    held = new Set(Array.isArray(saved) ? saved.filter((who): who is string => typeof who === 'string') : []);
  } catch {
    held = new Set();
  }
  return held;
}

export function keepsOriginal(speaker: string | null | undefined): boolean {
  return !!speaker && load().has(speaker.toLowerCase());
}

export function subscribeKeepsOriginal(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * The reader flipped one of this person's lines by hand. Answers 'held' or
 * 'released' on the tap that changes how the whole chat reads, else null.
 */
export function noteOriginalFlip(speaker: string | null | undefined, to: 'original' | 'translation'): 'held' | 'released' | null {
  if (!speaker) return null;
  const who = speaker.toLowerCase();
  const people = load();
  const holding = people.has(who);
  // Only flips away from how the chat reads now count.
  if (holding === (to === 'original')) return null;
  const count = (taps.get(who) ?? 0) + 1;
  if (count < TAPS) {
    taps.set(who, count);
    return null;
  }
  taps.delete(who);
  if (holding) people.delete(who);
  else people.add(who);
  try { storage.set(KEY, JSON.stringify([...people])); } catch { /* lasts for this visit */ }
  listeners.forEach((listener) => listener());
  return holding ? 'released' : 'held';
}

/** Tests only. */
export function __resetKeepsOriginal(): void {
  held = null;
  taps.clear();
}
