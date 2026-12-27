/**
 * Auto-translate preference
 * =========================
 * Whether the app may translate a post without being asked.
 *
 * Mirrors web's `src/lib/auto-translate-setting.ts`, including the key name and
 * the "on unless explicitly turned off" default, so the two clients behave the
 * same way for the same reader.
 *
 * MMKV rather than AsyncStorage because this is read synchronously during
 * render, inside an effect that must decide before the card paints. An async
 * read would mean either a first frame that never auto-translates or a state
 * round-trip per card in the feed.
 *
 * @module libs/auto-translate-setting
 */

import { storage } from './storage';
import { mirrorDurable, restoreDurable } from './durable-setting';
import { hasAiConsent, subscribeAiConsent } from './ai-consent';

const AUTO_TRANSLATE_KEY = 'dehub-auto-translate';
const listeners = new Set<() => void>();

export function subscribeAutoTranslate(listener: () => void): () => void {
  listeners.add(listener);
  // Giving or withdrawing AI permission turns auto-translate on or off too.
  const unsubscribeConsent = subscribeAiConsent(listener);
  return () => { listeners.delete(listener); unsubscribeConsent(); };
}

/**
 * Read at call time rather than cached in a module constant, so a change
 * applies to the next card without an app restart.
 */
export function autoTranslateEnabled(): boolean {
  // Translation goes to third-party AI, which the App Store build only uses
  // with the user's permission (libs/ai-consent).
  if (!hasAiConsent()) return false;
  try {
    return storage.getString(AUTO_TRANSLATE_KEY) !== 'off';
  } catch {
    // Storage unavailable — fall back to the default rather than silently
    // switching the feature off for the session.
    return true;
  }
}

export function setAutoTranslateEnabled(enabled: boolean): void {
  try {
    storage.set(AUTO_TRANSLATE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Storage disabled; the setting just will not persist.
  }
  mirrorDurable(AUTO_TRANSLATE_KEY, enabled ? 'on' : 'off');
  listeners.forEach((listener) => listener());
}

// A choice MMKV lost comes back from its copy on launch (see durable-setting).
export const autoTranslateRestored = restoreDurable(AUTO_TRANSLATE_KEY, 'string', () =>
  listeners.forEach((listener) => listener()),
);

// "See original" twice in a row on text that was translated without being
// asked: the reader probably doesn't want auto-translate. Offer the switch
// right there (components/ui/AutoTranslateOffToast), at most once a day.
// Same rules as web's src/lib/auto-translate-setting.ts.
const NUDGE_SHOWN_KEY = 'riftn.autoTranslate.offNudgeAt';
const NUDGE_EVERY_MS = 24 * 60 * 60 * 1000;
// A post's title and body revert together from one tap.
const SAME_TAP_MS = 600;
// Two taps far apart aren't "in a row".
const STREAK_WINDOW_MS = 10 * 60 * 1000;
let originalStreak = 0;
let lastOriginalTap = 0;

/** Counts a "See original" tap on auto-translated text. True when the off switch should be offered. */
export function noteAutoOriginalTap(now = Date.now()): boolean {
  if (!autoTranslateEnabled()) return false;
  if (now - lastOriginalTap < SAME_TAP_MS) return false;
  if (now - lastOriginalTap > STREAK_WINDOW_MS) originalStreak = 0;
  lastOriginalTap = now;
  originalStreak += 1;
  if (originalStreak < 2) return false;
  originalStreak = 0;
  try {
    const last = Number(storage.getString(NUDGE_SHOWN_KEY) || 0);
    if (last && now - last < NUDGE_EVERY_MS) return false;
    storage.set(NUDGE_SHOWN_KEY, String(now));
  } catch {
    // Storage unavailable; offer it anyway.
  }
  return true;
}

/** The reader asked for a translation, so the streak is broken. */
export function resetAutoOriginalStreak(): void {
  originalStreak = 0;
  lastOriginalTap = 0;
}
