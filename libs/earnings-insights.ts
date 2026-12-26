/**
 * What the Earnings pages read out of a per-day series: which peaks carry a
 * picture, the best weekday, the busiest hour, and the month behind the
 * calendar. Pure, and the same file on web (src/lib) and app (libs).
 */

/** One day (YYYY-MM-DD) and its number. */
export interface DayValue { date: string; value: number }

const at = (day: string) => new Date(`${day}T12:00:00Z`);
/** 0 = Monday ... 6 = Sunday. */
export const weekdayOf = (day: string) => (at(day).getUTCDay() + 6) % 7;

/** Indexes of the highest points that can carry a picture without touching (`minGap` is a share of the width). */
export function peakIndexes(values: number[], usable: (index: number) => boolean, max = 3, minGap = 0.16): number[] {
  const last = Math.max(1, values.length - 1);
  const picked: number[] = [];
  const order = values.map((v, i) => [v, i] as const).filter(([v, i]) => v > 0 && usable(i)).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  for (const [, i] of order) {
    if (picked.length >= max) break;
    if (picked.every((p) => Math.abs(p - i) / last >= minGap)) picked.push(i);
  }
  return picked.sort((a, b) => a - b);
}

export function bestDay(days: DayValue[]): DayValue | null {
  return days.reduce<DayValue | null>((best, d) => (d.value > 0 && (!best || d.value > best.value) ? d : best), null);
}

export interface WeekdayInsight {
  /** Average per weekday, Monday first. */
  averages: number[];
  /** The weekday that stands out, or 'weekend' when Saturday and Sunday are the two best. */
  best: number | 'weekend';
  /** How far above the usual day it is, in percent. */
  above: number;
}

/** Needs two full weeks and five days with something on them, or one busy Tuesday would be "your best weekday". */
export function weekdayInsight(days: DayValue[]): WeekdayInsight | null {
  if (days.length < 14 || activeDays(days).active < 5) return null;
  const sums = new Array<number>(7).fill(0);
  const counts = new Array<number>(7).fill(0);
  for (const d of days) {
    const w = weekdayOf(d.date);
    sums[w] += d.value;
    counts[w] += 1;
  }
  const averages = sums.map((s, i) => (counts[i] ? s / counts[i] : 0));
  const usual = sums.reduce((a, b) => a + b, 0) / days.length;
  if (usual <= 0) return null;
  const order = averages.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]);
  const weekend = order[0][1] >= 5 && order[1][1] >= 5;
  const top = weekend ? (averages[5] + averages[6]) / 2 : order[0][0];
  const above = Math.round((top / usual - 1) * 100);
  return above >= 5 ? { averages, best: weekend ? 'weekend' : order[0][1], above } : null;
}

/** The busiest local hour, once there are at least `min` events to judge by. */
export function busiestHour(hours: number[] | null | undefined, min: number): { hour: number; blocks: number[]; hot: number } | null {
  if (!hours || hours.length !== 24 || hours.reduce((a, b) => a + b, 0) < min) return null;
  const hour = hours.indexOf(Math.max(...hours));
  const blocks = Array.from({ length: 8 }, (_, i) => hours[i * 3] + hours[i * 3 + 1] + hours[i * 3 + 2]);
  return { hour, blocks, hot: Math.floor(hour / 3) };
}

/** `month` (YYYY-MM) moved by `by` months. */
export function shiftMonth(month: string, by: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

export function monthDays(month: string): string[] {
  const count = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** The days to ask the server for: the month so far, never past `today`. */
export function monthRange(month: string, today: string): { from: string; to: string } {
  const days = monthDays(month);
  const end = days[days.length - 1];
  return { from: days[0], to: end > today ? today : end };
}

/** Days with something on them, and the longest run of them in a row. */
export function activeDays(days: DayValue[]): { active: number; streak: number } {
  let active = 0;
  let run = 0;
  let streak = 0;
  for (const d of days) {
    run = d.value > 0 ? run + 1 : 0;
    if (d.value > 0) active += 1;
    streak = Math.max(streak, run);
  }
  return { active, streak };
}

/** Posts whose picture reads at calendar size; text and audio posts keep the plain shade. */
export const hasPicture = (postType: string | null | undefined) => /video|image|short|live/.test(postType ?? '');

/** One day that stood out of the usual run: far above it, or far below. */
export interface SwingMark { index: number; up: boolean; /** Against the usual day, in percent: 212 above, -38 below. */ pct: number }

/**
 * The spikes and dips to mark on a graph, and the range a usual day falls in.
 * Needs two weeks and five days with something on them. The last point is
 * today, still filling up, so it can be a spike but never a dip; dips only
 * show for somebody with something on most days.
 */
export function swingMarks(values: number[], minGap = 0.08): { marks: SwingMark[]; usual: [number, number] | null } {
  const active = values.filter((v) => v > 0).length;
  const full = values.slice(0, -1);
  if (values.length < 14 || active < 5) return { marks: [], usual: null };
  const mean = full.reduce((a, b) => a + b, 0) / full.length;
  if (mean <= 0) return { marks: [], usual: null };
  const last = values.length - 1;
  const marks: SwingMark[] = [];
  const add = (order: number[], up: boolean, max: number) => {
    let left = max;
    for (const i of order) {
      if (!left) break;
      if (marks.some((m) => Math.abs(m.index - i) / last < minGap)) continue;
      // A quiet week is one dip, not one per day.
      if (!up && marks.some((m) => !m.up && values.slice(Math.min(m.index, i), Math.max(m.index, i) + 1).every((v) => v <= mean * 0.4))) continue;
      marks.push({ index: i, up, pct: Math.round((values[i] / mean - 1) * 100) });
      left -= 1;
    }
  };
  const at = values.map((_, i) => i);
  add(at.filter((i) => values[i] >= mean * 2).sort((a, b) => values[b] - values[a] || b - a), true, 3);
  if (active >= values.length * 0.7) {
    add(at.filter((i) => i < last && values[i] <= mean * 0.4).sort((a, b) => values[a] - values[b] || b - a), false, 2);
  }
  const sorted = [...full].sort((a, b) => a - b);
  const q = (share: number) => sorted[Math.round((sorted.length - 1) * share)];
  const usual: [number, number] | null = marks.length && q(0.25) > 0 ? [q(0.25), q(0.75)] : null;
  return { marks: marks.sort((a, b) => a.index - b.index), usual };
}

/** "3.1x" the usual for 212 percent above it. */
export function timesText(pct: number): string {
  const times = pct / 100 + 1;
  return times >= 99.5 ? '99x+' : `${times < 10 ? Math.round(times * 10) / 10 : Math.round(times)}x`;
}

export type PostKind = 'video' | 'live' | 'photo' | 'music' | 'text';

/**
 * Each kind of post as a multiple of one of them: photos when there are any,
 * else the weakest that got something. Best first; empty with fewer than two
 * kinds, because then there is nothing to compare.
 */
export function kindMultiples(kinds: Array<{ kind: PostKind; value: number }>): { base: PostKind; rows: Array<{ kind: PostKind; times: number; share: number }> } | null {
  const some = kinds.filter((k) => k.value > 0).sort((a, b) => a.value - b.value);
  if (kinds.length < 2 || !some.length) return null;
  const base = some.find((k) => k.kind === 'photo') ?? some[0];
  const top = some[some.length - 1].value;
  return {
    base: base.kind,
    rows: [...kinds].sort((a, b) => b.value - a.value).map((k) => ({ kind: k.kind, times: k.value / base.value, share: k.value / top })),
  };
}

/** The side of a face on the supporter wall: 40 to 104, by how much of the top amount they tipped. */
export function faceSize(amount: number, top: number): number {
  return Math.round(40 + 64 * Math.sqrt(top > 0 ? Math.min(1, Math.max(0, amount / top)) : 0));
}

/** The top person stands between the next two, the rest follow in order. */
export function wallOrder<T>(people: T[]): T[] {
  return people.length > 1 ? [people[1], people[0], ...people.slice(2)] : people;
}
