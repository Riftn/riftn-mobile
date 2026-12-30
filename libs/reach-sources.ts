/** Pure helpers for Post Info > Reach: "Where views came from" and date ranges. */
import type { PostEngagedTotals, PostReachRange, PostStats } from "../services/post-stats.service";


const KNOWN = new Set(["feed", "shorts", "profile", "search", "link", "notification", "chat", "community", "other"]);

export interface SourceRow { key: string; n: number; pct: number }

/** Every place the post was ever seen, in the same order whatever the range (busiest over the
 * whole life of the post first, Other last), with 0 where the range has none; percents add up to 100. */
export function sourceRows(bySource: Record<string, number>, known: Record<string, number> = {}): SourceRow[] {
  const n = (list: Record<string, number>, key: string) => Math.max(0, list[key] || 0);
  const total = Object.keys(bySource).reduce((s, key) => s + n(bySource, key), 0);
  const rows = [...new Set([...Object.keys(known), ...Object.keys(bySource)])]
    .filter(key => key !== "other" && KNOWN.has(key) && n(known, key) + n(bySource, key) > 0)
    .sort((a, b) => n(known, b) - n(known, a) || n(bySource, b) - n(bySource, a))
    .map(key => ({ key, n: n(bySource, key) }));
  const rest = total - rows.reduce((s, r) => s + r.n, 0);
  const everOther = Object.keys(known).some(key => (key === "other" || !(KNOWN.has(key))) && n(known, key) > 0);
  if (rest > 0 || everOther) rows.push({ key: "other", n: rest });
  if (total <= 0) return rows.map(r => ({ ...r, pct: 0 }));
  // Largest-remainder rounding, so the list never adds to 99% or 101%.
  const exact = rows.map(r => (r.n / total) * 100);
  const pct = exact.map(Math.floor);
  let left = 100 - pct.reduce((s, v) => s + v, 0);
  exact
    .map((v, i) => [v - Math.floor(v), i] as const)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => { if (left > 0) { pct[i] += 1; left -= 1; } });
  return rows.map((r, i) => ({ ...r, pct: pct[i] }));
}

// ── Date ranges ─────────────────────────────────────────────────────────

/** Post Info date ranges. "24h" and "custom" are Reach-only. */
export type StatsRange = "24h" | "7" | "30" | "90" | "all" | "custom";

/** The range a by-the-day tab (Overview, Earnings) shows for a Reach-only pick. */
export function rangeForDays(range: StatsRange): Exclude<StatsRange, "24h" | "custom"> {
  return range === "24h" ? "7" : range === "custom" ? "30" : range;
}

/** A custom range: first and last UTC day, both included (YYYY-MM-DD). */
export interface CustomDays { from: string; to: string }

export interface ReachWindow {
  reach: PostReachRange;
  engaged: PostEngagedTotals | null;
  /** New viewers (members + signed out) in the range, or null without per-day numbers. */
  people: number | null;
}

const total = (list: number[]) => list.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

/** Everything the Reach card shows for one range. Custom ranges add up the per-day numbers. */
export function reachWindow(stats: Pick<PostStats, "sources" | "engaged" | "daily">, range: StatsRange, custom?: CustomDays | null): ReachWindow | null {
  const { sources, engaged, daily } = stats;
  if (!sources) return null;
  if (range === "custom") {
    if (!custom || !daily || !sources.daily) return null;
    const idx: number[] = [];
    daily.days.forEach((d, i) => { if (d >= custom.from && d <= custom.to) idx.push(i); });
    const pick = (list: number[] | undefined) => idx.map(i => list?.[i] ?? 0);
    const bySource: Record<string, number> = {};
    for (const [k, list] of Object.entries(sources.daily.src || {})) {
      const n = total(pick(list));
      if (n > 0) bySource[k] = n;
    }
    let engagedTotals: PostEngagedTotals | null = null;
    if (engaged?.daily) {
      const sessions = total(pick(engaged.daily.sessions));
      const seconds = total(pick(engaged.daily.seconds));
      const finished = total(pick(engaged.daily.finished));
      engagedTotals = {
        sessions,
        seconds,
        avgSeconds: sessions ? Math.round(seconds / sessions) : 0,
        finishedPct: sessions ? Math.round((finished / sessions) * 100) : 0,
      };
    }
    return {
      reach: { impressions: total(pick(sources.daily.imp)), views: total(Object.values(bySource)), bySource },
      engaged: engagedTotals,
      people: total(pick(daily.signedIn)) + total(pick(daily.signedOut)),
    };
  }
  const reach = sources.ranges?.[range] ?? sources.ranges?.all;
  if (!reach) return null;
  const last = (list: number[] | undefined) => {
    const l = list ?? [];
    return range === "all" ? l : l.slice(-(range === "24h" ? 1 : Number(range)));
  };
  return {
    reach,
    engaged: engaged?.ranges?.[range] ?? null,
    people: daily ? total(last(daily.signedIn)) + total(last(daily.signedOut)) : null,
  };
}

/** Last `n` UTC days up to today, or from the post's first day if it is younger. */
export function defaultCustomDays(days: string[], n = 14): CustomDays {
  const to = days[days.length - 1] ?? new Date().toISOString().slice(0, 10);
  const from = days[Math.max(0, days.length - n)] ?? to;
  return { from, to };
}

/** One UTC day before or after `day` (YYYY-MM-DD). */
export function shiftDay(day: string, by: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + by * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}
