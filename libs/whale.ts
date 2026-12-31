import { getBadgeName, resolveBadgeBalance, resolveBadgeLock } from "./misc";

const WHALES = new Set(["Killer Whale", "Blue Whale", "Megalodon"]);

/** Holds a whale badge and shows it. */
export function isWhale(user: Record<string, any> | null | undefined): boolean {
  if (!user || user.hideBadgeAndBalance === true) return false;
  const tier = getBadgeName(resolveBadgeBalance(user), { lock: resolveBadgeLock(user), username: user.username });
  return !!tier && WHALES.has(tier);
}

type Arrival = { status: string; address?: string; user?: { address?: string }; meta?: Record<string, any> };

/** Each whale's newest opening of the live, by address. */
export function greetedArrivals<T extends Arrival>(rows: T[]): Map<string, T> {
  const newest = new Map<string, T>();
  for (const row of rows) {
    const who = (row.address || row.user?.address || "").toLowerCase();
    if (who && row.status === "JOINED" && row.meta?.arrival === true) newest.set(who, row);
  }
  return newest;
}
