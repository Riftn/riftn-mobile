import { useSyncExternalStore } from 'react';
import { storage } from './storage';

// IDs are persisted independently of display order and the Stories / Live shelf.
export const todayBackgrounds = [
  { id: 'wave', poster: () => require('../assets/today-bar/wave.webp') },
  { id: 'clouds', poster: () => require('../assets/today-bar/clouds.webp') },
  { id: 'stardust', poster: () => require('../assets/today-bar/stardust.webp') },
  { id: 'sunset', poster: () => require('../assets/today-bar/sunset.webp') },
  { id: 'aurora', poster: () => require('../assets/today-bar/aurora.webp') },
  { id: 'blossom', poster: () => require('../assets/today-bar/blossom.webp') },
  { id: 'chrome', poster: () => require('../assets/today-bar/chrome.webp') },
  { id: 'galaxy', poster: () => require('../assets/today-bar/galaxy.webp') },
  { id: 'lava', poster: () => require('../assets/today-bar/lava.webp') },
  { id: 'lagoon', poster: () => require('../assets/today-bar/lagoon.webp') },
  { id: 'gold', poster: () => require('../assets/today-bar/gold.webp') },
  { id: 'neon-rain', poster: () => require('../assets/today-bar/neon-rain.webp') },
  { id: 'blue-glass', poster: () => require('../assets/today-bar/blue-glass.webp') },
  { id: 'eclipse', poster: () => require('../assets/today-bar/eclipse.webp') },
  { id: 'matrix', poster: () => require('../assets/today-bar/matrix.webp') },
  { id: 'snowfall', poster: () => require('../assets/today-bar/snowfall.webp') },
  { id: 'koi', poster: () => require('../assets/today-bar/koi.webp') },
  { id: 'equalizer', poster: () => require('../assets/today-bar/equalizer.webp') },
  { id: 'dunes', poster: () => require('../assets/today-bar/dunes.webp') },
  { id: 'fireflies', poster: () => require('../assets/today-bar/fireflies.webp') },
  { id: 'opal', poster: () => require('../assets/today-bar/opal.webp') },
  { id: 'outrun', poster: () => require('../assets/today-bar/outrun.webp') },
  { id: 'moonlight', poster: () => require('../assets/today-bar/moonlight.webp') },
].map(({ id, poster }) => ({
  id,
  poster,
  label: id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' '),
}));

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
