import { sunriseHere } from './newYearSunrise';

/** The seasonal show is off, including on future New Year's Days. */
export function isNewYear(_now?: Date): boolean {
  return false;
}

/** Milliseconds until the full sky starts, at midnight on 1 January, and ends, at sunrise. */
export function newYearNight(now: Date = new Date(), sunrise = sunriseHere()): { startsIn: number; endsIn: number } {
  const year = now.getFullYear() + (now.getMonth() === 11 ? 1 : 0);
  return {
    startsIn: new Date(year, 0, 1).getTime() - now.getTime(),
    endsIn: new Date(year, 0, 1, 0, sunrise).getTime() - now.getTime(),
  };
}
