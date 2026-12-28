/** Pure helpers for Post Info > Reach: "Where views came from" and date ranges. */
import type { PostEngagedTotals, PostReachRange, PostStats } from "../services/post-stats.service";


/** How many named places to list before the rest fold into Other. */
const TOP = 4;
const KNOWN = new Set(["feed", "shorts", "profile", "search", "link", "notification", "chat", "community", "other"]);

export interface SourceRow { key: string; n: number; pct: number }

/** Biggest places first, the rest folded into Other; percents add up to 100.
 * `known` is the whole life of the post: a place used before but not in this range stays listed with 0. */
export function sourceRows(bySource: Record<string, number>, known: Record<string, number> = {}): SourceRow[] {
  const total = Object.values(bySource).reduce((sum, n) => sum + Math.max(0, n || 0), 0);
  const unused = (keys: Array<string | undefined>) => keys.flatMap(key => (key ? [{ key, n: 0, pct: 0 }] : []));
  const before = Object.entries(known).filter(([k, n]) => k !== "other" && KNOWN.has(k) && n > 0 && !(bySource[k] > 0)).sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([k]) => k);
  const hadOther = known.other > 0 ? "other" : undefined;
  if (total <= 0) return unused([...before, hadOther]);
  const named = Object.entries(bySource)
    .filter(([k, n]) => k !== "other" && KNOWN.has(k) && n > 0)
    .sort((a, b) => b[1] - a[1]);
  const top = named.slice(0, TOP);
  const rest = total - top.reduce((sum, [, n]) => sum + n, 0);
  const rows = top.map(([key, n]) => ({ key, n }));
  if (rest > 0) rows.push({ key: "other", n: rest });
  // Largest-remainder rounding, so the list never adds to 99% or 101%.
  const exact = rows.map(r => (r.n / total) * 100);
  const pct = exact.map(Math.floor);
  let left = 100 - pct.reduce((sum, n) => sum + n, 0);
  exact
    .map((v, i) => [v - Math.floor(v), i] as const)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => { if (left > 0) { pct[i] += 1; left -= 1; } });
  const used = rows.map((r, i) => ({ ...r, pct: pct[i] }));
  const other = used.filter(r => r.key === "other");
  return [...used.filter(r => r.key !== "other"), ...unused(before), ...(other.length ? other : unused([hadOther]))];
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
