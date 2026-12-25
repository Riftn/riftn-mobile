/**
 * Date windows for the shared trend chart: which slice of a per-day (or
 * per-hour) series a range covers, the same-length slice just before it, and
 * the change between the two.
 */

/** First and last day, both included (YYYY-MM-DD). */
export interface DayWindow { from: string; to: string }

/** `day` moved by `by` days. */
export function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

/** Days from `from` to `to`, both included. */
export function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
}

/** [start, end) of the rows whose day falls inside `w`; null when none do. */
export function windowIndexes(days: string[], w: DayWindow): [number, number] | null {
  let start = -1;
  let end = -1;
  days.forEach((d, i) => {
    if (d >= w.from && d <= w.to) {
      if (start < 0) start = i;
      end = i + 1;
    }
  });
  return start < 0 ? null : [start, end];
}

/** [start, end) of the last `n` rows; every row for null. */
export function lastIndexes(length: number, n: number | null): [number, number] {
  return n == null ? [0, length] : [Math.max(0, length - n), length];
}

/**
 * The same number of rows just before [start, end). When the series does not
 * reach back that far it is null, unless `padBefore` says the missing rows were
 * genuinely zero (a post that did not exist yet).
 */
export function previousSlice(values: number[], start: number, end: number, padBefore = false): number[] | null {
  const len = end - start;
  if (len <= 0) return null;
  const from = start - len;
  if (from >= 0) return values.slice(from, start);
  if (!padBefore) return null;
  return [...new Array<number>(-from).fill(0), ...values.slice(0, start)];
}

export const sumOf = (list: number[]) => list.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

/** Absolute and percent change; pct is null when there was nothing before. */
export function changeOf(now: number, before: number | null | undefined): { abs: number; pct: number | null } | null {
  if (before == null || !Number.isFinite(before) || !Number.isFinite(now)) return null;
  return { abs: now - before, pct: before > 0 ? ((now - before) / before) * 100 : null };
}
