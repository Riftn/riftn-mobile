/**
 * "Post backgrounds in feeds" (Settings > Appearance > Layout). On by default (owner 2026-12-13); a reader can switch it off.
 *
 * Creators pick a backdrop for their text posts (hold your profile header). It
 * always shows on their profile and on an opened post; this switch lets a
 * reader see it on Home too. Per device, same key as web's
 * src/lib/feed-post-bg-setting.ts. MMKV so the feed reads it during render.
 *
 * @module libs/feed-post-bg-setting
 */

import { storage } from './storage';
import { mirrorDurable, restoreDurable } from './durable-setting';

const KEY = 'riftn.feedPostBg';
const listeners = new Set<() => void>();

export function subscribeFeedPostBg(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function feedPostBgEnabled(): boolean {
  try {
    return storage.getString(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setFeedPostBgEnabled(enabled: boolean): void {
  try {
    storage.set(KEY, enabled ? 'on' : 'off');
  } catch {
    // Storage unavailable; the choice just will not persist.
  }
  mirrorDurable(KEY, enabled ? 'on' : 'off');
  listeners.forEach((listener) => listener());
}

// A choice MMKV lost comes back from its copy on launch (see durable-setting).
export const feedPostBgRestored = restoreDurable(KEY, 'string', () =>
  listeners.forEach((listener) => listener()),
);
