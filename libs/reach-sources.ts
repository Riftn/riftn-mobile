/** Pure helpers for Post Info > Reach "Where views came from". */

/** How many named places to list before the rest fold into Other. */
const TOP = 4;
const KNOWN = new Set(["feed", "shorts", "profile", "search", "link", "notification", "chat", "community", "other"]);

export interface SourceRow { key: string; n: number; pct: number }

/** Biggest places first, the rest folded into Other; percents add up to 100. */
export function sourceRows(bySource: Record<string, number>): SourceRow[] {
  const total = Object.values(bySource).reduce((sum, n) => sum + Math.max(0, n || 0), 0);
  if (total <= 0) return [];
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
  return rows.map((r, i) => ({ ...r, pct: pct[i] }));
}
