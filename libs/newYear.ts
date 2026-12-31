/**
 * New Year fireworks (components/NewYear): 31 December to 2 January, on the
 * phone's own clock. Web keeps the same days (src/lib/new-year.ts).
 */
export function isNewYear(now: Date = new Date()): boolean {
  const day = now.getDate();
  return now.getMonth() === 11 ? day === 31 : now.getMonth() === 0 && day <= 2;
}

const FINALE_MS = 30_000;

/** Milliseconds until the first half minute of the year starts and ends, when the sky fills up. */
export function newYearFinale(now: Date = new Date()): { startsIn: number; endsIn: number } {
  const year = now.getFullYear() + (now.getMonth() === 11 ? 1 : 0);
  const startsIn = new Date(year, 0, 1).getTime() - now.getTime();
  return { startsIn, endsIn: startsIn + FINALE_MS };
}
