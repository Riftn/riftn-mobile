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
    // Older builds also saved Wave when someone only toggled visibility.
    const background = saved?.background === 'wave' && !saved?.swiped ? null : saved?.background;
    return {
      hidden: saved?.hidden === true,
      index: todayBackgrounds.findIndex(item => item.id === background),
    };
  } catch {
    return { hidden: false, index: -1 };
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
    storage.set(key, JSON.stringify({ hidden: next.hidden, background: todayBackgrounds[next.index]?.id ?? null, swiped: next.index >= 0 }));
  } catch { /* Keep the choice in memory when device storage is unavailable. */ }
  listeners.forEach(listener => listener());
}

export function useTodayBarHidden() {
  return useSyncExternalStore(subscribe, () => current.hidden, () => false);
}

export function useTodayBackground() {
  return useSyncExternalStore(subscribe, () => current.index, () => -1);
}

export function setTodayBarHidden(hidden: boolean) {
  save({ ...current, hidden });
}

export function selectTodayBackground(index: number) {
  if (Number.isInteger(index) && (index === -1 || todayBackgrounds[index])) save({ ...current, index });
}

export function stepTodayBackground(direction: 1 | -1) {
  // Original is the slot before the first theme, and swiping back restores it.
  const next = current.index + direction;
  if (next < -1) selectTodayBackground(todayBackgrounds.length - 1);
  else if (next >= todayBackgrounds.length) selectTodayBackground(-1);
  else selectTodayBackground(next);
}
