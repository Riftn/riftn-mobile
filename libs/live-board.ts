/** What the Live board ranks on: one longest stream, or all live time added up. */
export type LiveMetric = 'longest' | 'total';

/** Whole hours and minutes, so a row reads "14h 20m". */
export function liveTime(seconds: number): { h: number; m: number } {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  return { h: Math.floor(minutes / 60), m: minutes % 60 };
}

interface LiveRow {
  liveLongest?: number;
  liveTotal?: number;
}

export function rankLive<T extends LiveRow>(rows: readonly T[], metric: LiveMetric): T[] {
  const score = (row: T) => (metric === 'longest' ? row.liveLongest : row.liveTotal) ?? 0;
  return [...rows].sort((a, b) => score(b) - score(a));
}
