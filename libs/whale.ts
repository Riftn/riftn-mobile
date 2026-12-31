import { getBadgeName, resolveBadgeBalance, resolveBadgeLock } from "./misc";

const WHALES = new Set(["Killer Whale", "Blue Whale", "Megalodon"]);

/** Holds a whale badge and shows it. */
export function isWhale(user: Record<string, any> | null | undefined): boolean {
  if (!user || user.hideBadgeAndBalance === true) return false;
  const tier = getBadgeName(resolveBadgeBalance(user), { lock: resolveBadgeLock(user), username: user.username });
  return !!tier && WHALES.has(tier);
}
