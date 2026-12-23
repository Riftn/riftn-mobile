/**
 * The numbers behind Stats > Developer ecosystem: what the community asked for
 * and got built. Same rules on web (riftn-web src/lib/dev-ecosystem.ts).
 * Ship dates come from `feature_request_ship_dates`, written the moment a
 * request is marked shipped.
 */
export const ECOSYSTEM_DAYS = 30;

export interface ShipRow {
  shipped_at: string;
  wallet: string | null;
}

/** First moment of the window: 30 local days, today included. */
export function windowStart(now: number): Date {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (ECOSYSTEM_DAYS - 1));
}

/** One entry per day, oldest first, days with nothing shipped included. */
export function shippedPerDay(rows: readonly ShipRow[], now: number): { day: number; shipped: number }[] {
  const start = windowStart(now);
  const days = Array.from({ length: ECOSYSTEM_DAYS }, (_, i) => ({
    day: new Date(start.getFullYear(), start.getMonth(), start.getDate() + i).getTime(),
    shipped: 0,
  }));
  const byDay = new Map(days.map(entry => [entry.day, entry] as const));
  for (const row of rows) {
    const entry = byDay.get(new Date(row.shipped_at).setHours(0, 0, 0, 0));
    if (entry) entry.shipped += 1;
  }
  return days;
}

/** People by shipped ideas. Counted by wallet, so a renamed account stays one person. */
export function topMakers(rows: readonly ShipRow[], leaveOut: ReadonlySet<string>, limit: number): { wallet: string; shipped: number }[] {
  const totals = new Map<string, number>();
  for (const { wallet } of rows) {
    const key = wallet?.toLowerCase();
    if (key && !leaveOut.has(key)) totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  return [...totals]
    .map(([wallet, shipped]) => ({ wallet, shipped }))
    .sort((a, b) => b.shipped - a.shipped || a.wallet.localeCompare(b.wallet))
    .slice(0, limit);
}

/** A release note without its trailing change number. */
export const releaseNote = (note: string) => note.replace(/\s*\(#\d+\)\s*$/, '').trim();

export interface ServiceCheck {
  ok: boolean;
  ms: number;
}

/** Ask an address whether it answers. Any answer below a server error counts; the agent address says 405 to a plain visit. */
export async function checkService(url: string): Promise<ServiceCheck> {
  const started = Date.now();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: stop.signal });
    return { ok: response.status < 500, ms: Date.now() - started };
  } catch {
    return { ok: false, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}
