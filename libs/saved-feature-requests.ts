/**
 * Saved Build requests
 * ====================
 * The bookmark on a Build request card, and the "Saved" chip that lists them.
 * Kept on this device (AsyncStorage), newest first. One shared store so every
 * card and the chip agree the moment one changes.
 *
 * @module libs/saved-feature-requests
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'riftn.build.saved';
const MAX_SAVED = 500;

let ids: string[] = [];
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function load() {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const stored = parsed.filter((id): id is string => typeof id === 'string');
      // Anything toggled while the read was out wins over what was on disk.
      ids = [...ids, ...stored.filter((id) => !ids.includes(id))].slice(0, MAX_SAVED);
      emit();
    })
    .catch(() => {});
}

function persist() {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(ids)).catch(() => {});
}

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => ids;

/** Save or unsave one request. Returns whether it is saved now. */
export function toggleSavedFeatureRequest(id: string): boolean {
  const saved = ids.includes(id);
  ids = saved ? ids.filter((x) => x !== id) : [id, ...ids].slice(0, MAX_SAVED);
  persist();
  emit();
  return !saved;
}

/** The saved request ids (newest first) and a toggle. */
export function useSavedFeatureRequests() {
  const saved = useSyncExternalStore(subscribe, snapshot, snapshot);
  const isSaved = useCallback((id: string) => saved.includes(id), [saved]);
  return { savedIds: saved, isSaved, toggle: toggleSavedFeatureRequest };
}
