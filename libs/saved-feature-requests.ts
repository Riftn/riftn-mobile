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

type LoadState = 'loading' | 'ready' | 'error';
let snapshot: { ids: string[]; loadState: LoadState } = { ids: [], loadState: 'loading' };
let reading = false;
let writes = Promise.resolve();
const pending = new Set<string>();
const listeners = new Set<() => void>();

function update(ids: string[], loadState: LoadState) {
  snapshot = { ids, loadState };
  for (const listener of listeners) listener();
}

function persist(ids: string[]) {
  // A slow write must finish before the next snapshot reaches disk.
  writes = writes.then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(ids))).catch(() => {});
}

function load() {
  if (reading || snapshot.loadState === 'ready') return;
  reading = true;
  if (snapshot.loadState === 'error') update(snapshot.ids, 'loading');
  AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      const parsed: unknown = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error('Invalid saved request list');
      const stored = parsed.filter((id): id is string => typeof id === 'string');
      // Keep local saves newest first. An explicit unsave also wins over disk.
      const ids = [...snapshot.ids, ...stored.filter(id => !pending.has(id))].slice(0, MAX_SAVED);
      if (pending.size) persist(ids);
      pending.clear();
      reading = false;
      update(ids, 'ready');
    })
    .catch(() => {
      // Retain pending edits for retry. Never write an incomplete list.
      reading = false;
      update(snapshot.ids, 'error');
    });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;

/** Save or unsave one request. Returns whether it is saved now. */
export function toggleSavedFeatureRequest(id: string): boolean {
  const { ids, loadState } = snapshot;
  const save = !ids.includes(id);
  const next = save ? [id, ...ids].slice(0, MAX_SAVED) : ids.filter(x => x !== id);
  if (loadState === 'ready') persist(next);
  else pending.add(id);
  update(next, loadState);
  load();
  return save;
}

/** The saved request ids (newest first) and a toggle. */
export function useSavedFeatureRequests() {
  const { ids, loadState } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const isSaved = useCallback((id: string) => ids.includes(id), [ids]);
  return { savedIds: ids, isSaved, toggle: toggleSavedFeatureRequest, loadState, retryLoad: load };
}
