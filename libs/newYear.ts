import { sunriseHere } from './newYearSunrise';

/**
 * New Year fireworks (components/NewYear): 31 December to 2 January, on the
 * phone's own clock. Web keeps the same days (src/lib/new-year.ts).
 */
export function isNewYear(now: Date = new Date()): boolean {
  const day = now.getDate();
  return now.getMonth() === 11 ? day === 31 : now.getMonth() === 0 && day <= 2;
}

/** Milliseconds until the full sky starts, at midnight on 1 January, and ends, at sunrise. */
export function newYearNight(now: Date = new Date(), sunrise = sunriseHere()): { startsIn: number; endsIn: number } {
  const year = now.getFullYear() + (now.getMonth() === 11 ? 1 : 0);
  return {
    startsIn: new Date(year, 0, 1).getTime() - now.getTime(),
    endsIn: new Date(year, 0, 1, 0, sunrise).getTime() - now.getTime(),
  };
}
