/**
 * How long a creation usually takes this person on this maker, from their own
 * finished ones on this phone. The makers report no progress, so there is no
 * other honest number. Same rules as web's src/lib/creator/usualTime.ts.
 */
import { storage } from './storage';

const KEY = 'riftn.creator.took';
/** Fewer finished ones than this say nothing about the next. */
const ENOUGH = 2;
const KEPT = 12;

function read(): Record<string, number[]> {
  try {
    return JSON.parse(storage.getString(KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function rememberTime(maker: string, seconds: number): void {
  // Longer than a render may run: the app was closed and came back for it.
  if (!(seconds >= 1 && seconds <= 900)) return;
  const took = read();
  took[maker] = [Math.round(seconds), ...(took[maker] ?? [])].slice(0, KEPT);
  storage.set(KEY, JSON.stringify(took));
}

/** The middle one, in seconds. Null until there are enough to go by. */
export function usualSeconds(maker: string): number | null {
  const took = read()[maker] ?? [];
  if (took.length < ENOUGH) return null;
  return [...took].sort((a, b) => a - b)[Math.floor(took.length / 2)];
}
