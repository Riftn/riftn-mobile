import { useSyncExternalStore } from 'react';
import { storage } from './storage';

// IDs are persisted independently of display order and the Stories / Live shelf.
export const todayBackgrounds = [
  'wave', 'clouds', 'stardust', 'sunset', 'aurora', 'blossom', 'chrome',
  'galaxy', 'lava', 'lagoon', 'gold', 'neon-rain', 'blue-glass', 'eclipse',
  'matrix', 'snowfall', 'koi', 'equalizer', 'dunes', 'fireflies',
  'opal', 'outrun', 'moonlight',
].map(id => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' ') }));

const key = 'riftn.todayBar.v1';
type TodayPreference = { hidden: boolean; index: number };

function read(): TodayPreference {
  try {
    const saved = JSON.parse(storage.getString(key) ?? '{}');
    return {
      hidden: saved?.hidden === true,
      index: Math.max(0, todayBackgrounds.findIndex(item => item.id === saved?.background)),
    };
  } catch {
    return { hidden: false, index: 0 };
  }
}

let current = read();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function save(next: TodayPreference) {
  if (current.index === next.index && current.hidden === next.hidden) return;
  current = next;
  try {
    storage.set(key, JSON.stringify({ hidden: next.hidden, background: todayBackgrounds[next.index].id }));
  } catch { /* Keep the choice in memory when device storage is unavailable. */ }
  listeners.forEach(listener => listener());
}

export function useTodayBarHidden() {
  return useSyncExternalStore(subscribe, () => current.hidden, () => false);
}

export function useTodayBackground() {
  return useSyncExternalStore(subscribe, () => current.index, () => 0);
}

export function setTodayBarHidden(hidden: boolean) {
  save({ ...current, hidden });
}

export function selectTodayBackground(index: number) {
  if (Number.isInteger(index) && todayBackgrounds[index]) save({ ...current, index });
}

export function stepTodayBackground(direction: 1 | -1) {
  const count = todayBackgrounds.length;
  selectTodayBackground((current.index + count + direction) % count);
}
