import { useSyncExternalStore } from 'react';
import { storage } from './storage';

// IDs are persisted independently of display order and the Stories / Live shelf.
export const todayBackgrounds = [
  { id: 'wave', label: 'Wave' },
  { id: 'clouds', label: 'Clouds' },
  { id: 'stardust', label: 'Stardust' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'blossom', label: 'Blossom' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'galaxy', label: 'Galaxy' },
  { id: 'lava', label: 'Lava' },
  { id: 'lagoon', label: 'Lagoon' },
  { id: 'gold', label: 'Gold' },
  { id: 'neon-rain', label: 'Neon rain' },
  { id: 'blue-glass', label: 'Blue glass' },
  { id: 'eclipse', label: 'Eclipse' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'snowfall', label: 'Snowfall' },
  { id: 'koi', label: 'Koi' },
  { id: 'equalizer', label: 'Equalizer' },
  { id: 'dunes', label: 'Dunes' },
  { id: 'fireflies', label: 'Fireflies' },
  { id: 'opal', label: 'Opal' },
  { id: 'outrun', label: 'Outrun' },
  { id: 'moonlight', label: 'Moonlight' },
] as const;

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
