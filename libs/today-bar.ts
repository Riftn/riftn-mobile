import { useSyncExternalStore } from 'react';
import { storage } from './storage';

// IDs are persisted independently of display order and the Stories / Live shelf.
export const todayBackgrounds = [
  { id: 'wave', poster: () => require('../assets/today-bar/wave.webp'), tile: () => require('../assets/today-bar/wave-tile.webp') },
  { id: 'clouds', poster: () => require('../assets/today-bar/clouds.webp'), tile: () => require('../assets/today-bar/clouds-tile.webp') },
  { id: 'stardust', poster: () => require('../assets/today-bar/stardust.webp'), tile: () => require('../assets/today-bar/stardust-tile.webp') },
  { id: 'sunset', poster: () => require('../assets/today-bar/sunset.webp'), tile: () => require('../assets/today-bar/sunset-tile.webp') },
  { id: 'aurora', poster: () => require('../assets/today-bar/aurora.webp'), tile: () => require('../assets/today-bar/aurora-tile.webp') },
  { id: 'blossom', poster: () => require('../assets/today-bar/blossom.webp'), tile: () => require('../assets/today-bar/blossom-tile.webp') },
  { id: 'chrome', poster: () => require('../assets/today-bar/chrome.webp'), tile: () => require('../assets/today-bar/chrome-tile.webp') },
  { id: 'galaxy', poster: () => require('../assets/today-bar/galaxy.webp'), tile: () => require('../assets/today-bar/galaxy-tile.webp') },
  { id: 'lava', poster: () => require('../assets/today-bar/lava.webp'), tile: () => require('../assets/today-bar/lava-tile.webp') },
  { id: 'lagoon', poster: () => require('../assets/today-bar/lagoon.webp'), tile: () => require('../assets/today-bar/lagoon-tile.webp') },
  { id: 'gold', poster: () => require('../assets/today-bar/gold.webp'), tile: () => require('../assets/today-bar/gold-tile.webp') },
  { id: 'neon-rain', poster: () => require('../assets/today-bar/neon-rain.webp'), tile: () => require('../assets/today-bar/neon-rain-tile.webp') },
  { id: 'blue-glass', poster: () => require('../assets/today-bar/blue-glass.webp'), tile: () => require('../assets/today-bar/blue-glass-tile.webp') },
  { id: 'eclipse', poster: () => require('../assets/today-bar/eclipse.webp'), tile: () => require('../assets/today-bar/eclipse-tile.webp') },
  { id: 'matrix', poster: () => require('../assets/today-bar/matrix.webp'), tile: () => require('../assets/today-bar/matrix-tile.webp') },
  { id: 'snowfall', poster: () => require('../assets/today-bar/snowfall.webp'), tile: () => require('../assets/today-bar/snowfall-tile.webp') },
  { id: 'koi', poster: () => require('../assets/today-bar/koi.webp'), tile: () => require('../assets/today-bar/koi-tile.webp') },
  { id: 'equalizer', poster: () => require('../assets/today-bar/equalizer.webp'), tile: () => require('../assets/today-bar/equalizer-tile.webp') },
  { id: 'dunes', poster: () => require('../assets/today-bar/dunes.webp'), tile: () => require('../assets/today-bar/dunes-tile.webp') },
  { id: 'fireflies', poster: () => require('../assets/today-bar/fireflies.webp'), tile: () => require('../assets/today-bar/fireflies-tile.webp') },
  { id: 'opal', poster: () => require('../assets/today-bar/opal.webp'), tile: () => require('../assets/today-bar/opal-tile.webp') },
  { id: 'outrun', poster: () => require('../assets/today-bar/outrun.webp'), tile: () => require('../assets/today-bar/outrun-tile.webp') },
  { id: 'moonlight', poster: () => require('../assets/today-bar/moonlight.webp'), tile: () => require('../assets/today-bar/moonlight-tile.webp') },
].map(({ id, poster, tile }) => ({
  id,
  poster,
  tile,
  label: id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' '),
}));

const key = 'riftn.todayBar.v1';
type TodayPreference = { hidden: boolean; index: number; createIndex: number };

function read(): TodayPreference {
  try {
    const saved = JSON.parse(storage.getString(key) ?? '{}');
    // Older builds also saved Wave when someone only toggled visibility.
    const background = saved?.background === 'wave' && !saved?.swiped ? null : saved?.background;
    return {
      hidden: saved?.hidden === true,
      createIndex: todayBackgrounds.findIndex(item => item.id === saved?.createBackground),
      index: todayBackgrounds.findIndex(item => item.id === background),
    };
  } catch {
    return { hidden: false, index: -1, createIndex: -1 };
  }
}

let current = read();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function save(next: TodayPreference) {
  if (current.index === next.index && current.createIndex === next.createIndex && current.hidden === next.hidden) return;
  current = next;
  try {
    storage.set(key, JSON.stringify({
      hidden: next.hidden,
      background: todayBackgrounds[next.index]?.id ?? null,
      swiped: next.index >= 0,
      createBackground: todayBackgrounds[next.createIndex]?.id ?? null,
    }));
  } catch { /* Keep the choice in memory when device storage is unavailable. */ }
  listeners.forEach(listener => listener());
}

export function useTodayBarHidden() {
  return useSyncExternalStore(subscribe, () => current.hidden, () => false);
}

export function useTodayBackground() {
  return useSyncExternalStore(subscribe, () => current.index, () => -1);
}

// The standalone Create key is opt-in independently of swiping the full bar.
export function useCreateBackground() {
  return useSyncExternalStore(subscribe, () => current.createIndex, () => -1);
}

export function selectCreateBackground(createIndex: number) {
  if (Number.isInteger(createIndex) && (createIndex === -1 || todayBackgrounds[createIndex])) {
    save({ ...current, createIndex });
  }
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
