/**
 * Whether the New Year fireworks move on a phone that asks for less motion.
 * Unset: they stand still and Home offers the button once. Web keeps the same
 * choice under its Animations switch (src/contexts/AnimationsContext.tsx).
 */
import { useSyncExternalStore } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { storage } from './storage';

const KEY = 'new-year-motion';
const ASKED_KEY = 'new-year-motion-asked';
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

const read = (key: string): boolean => {
  try { return storage.getBoolean(key) === true; } catch { return false; }
};
const write = (key: string, value: boolean) => {
  try { storage.set(key, value); } catch { /* storage off: nothing to keep */ }
};

export const newYearMotionOn = () => read(KEY);
export function setNewYearMotion(on: boolean): void {
  write(KEY, on);
  listeners.forEach(listener => listener());
}

export const newYearMotionAsked = () => read(ASKED_KEY);
export const markNewYearMotionAsked = () => write(ASKED_KEY, true);

/** `device`: the phone asks for less motion. `still`: and nobody switched the fireworks on. */
export function useNewYearMotion(): { device: boolean; still: boolean } {
  const device = !!useReducedMotion();
  const on = useSyncExternalStore(subscribe, newYearMotionOn);
  return { device, still: device && !on };
}
