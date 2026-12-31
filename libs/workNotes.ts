/**
 * What the app was busy with, for the freeze log (libs/jsStallMonitor).
 *
 * A freeze row said which screen it happened on and how long it took, never
 * what ran. The few places that start heavy work leave a short note here, and
 * a freeze picks up the notes written while it lasted. A note is one write
 * into a small ring, so it can stay on for everyone.
 */
const SIZE = 48;
const labels: string[] = new Array(SIZE).fill("");
const times: number[] = new Array(SIZE).fill(-1);
let next = 0;

export const workClock = (): number => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  return typeof perf?.now === "function" ? perf.now() : Date.now();
};

export function noteWork(label: string): void {
  labels[next] = label;
  times[next] = workClock();
  next = (next + 1) % SIZE;
}

/** The different notes written between two moments, oldest first. */
export function workBetween(from: number, to: number, limit = 6): string[] {
  const found: string[] = [];
  for (let i = 0; i < SIZE && found.length < limit; i++) {
    const at = (next + i) % SIZE;
    if (times[at] < from || times[at] > to || times[at] < 0) continue;
    if (!found.includes(labels[at])) found.push(labels[at]);
  }
  return found;
}

/** Test seam. */
export function __resetWorkNotesForTests(): void {
  labels.fill("");
  times.fill(-1);
  next = 0;
}
