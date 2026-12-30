/**
 * Entrances for people the creator wants noticed.
 *
 * A join says who somebody is and nothing about whether they subscribe or
 * what level they are, so a tier is only given to someone this stream has
 * shown to have it: a subscription or a gift heard here, a place on the
 * creator's own boards, or their own list of VIPs.
 */
import type { Arrivals, Tier } from './config';
import { MAX_FACES, userKey, type Notice, type RoomUser } from './feed';

export interface Known {
  subscribers: ReadonlySet<string>;
  supporters: ReadonlySet<string>;
  points: ReadonlyMap<string, number>;
}

/** Highest first: somebody in two tiers comes in as the higher one. */
const RANK: Tier[] = ['vip', 'subscriber', 'supporter', 'level'];

export function tierOf(user: RoomUser, a: Arrivals, known: Known): Tier | null {
  if (!a.on) return null;
  const key = userKey(user);
  if (!key) return null;
  const has: Record<Tier, boolean> = {
    vip: a.vips.includes((user.username ?? '').toLowerCase()) || (!!user.address && a.vips.includes(user.address.toLowerCase())),
    subscriber: known.subscribers.has(key),
    supporter: known.supporters.has(key),
    level: (known.points.get(key) ?? 0) >= a.minPoints,
  };
  return RANK.find((t) => a.tiers[t] && has[t]) ?? null;
}

export class ArrivalDesk {
  private last = new Map<string, number>();
  private group: { users: RoomUser[]; count: number; tier: Tier; since: number } | null = null;
  private n = 0;

  /** Someone came in. True when they get an entrance, now or with the group. */
  join(user: RoomUser, a: Arrivals, known: Known, now: number): boolean {
    const tier = tierOf(user, a, known);
    if (!tier) return false;
    const key = userKey(user);
    const last = this.last.get(key);
    if (last !== undefined && now - last < a.cooldownMin * 60_000) return false;
    this.last.set(key, now);
    if (this.last.size > 500) this.last.delete(this.last.keys().next().value as string);
    if (!this.group) this.group = { users: [user], count: 1, tier, since: now };
    else {
      if (this.group.users.length < MAX_FACES) this.group.users.push(user);
      this.group.count += 1;
      if (RANK.indexOf(tier) < RANK.indexOf(this.group.tier)) this.group.tier = tier;
    }
    return true;
  }

  /** The group, once it has waited long enough for others to join it. */
  take(a: Arrivals, now: number): Notice | null {
    if (!this.group || now - this.group.since < a.groupSec * 1000) return null;
    const g = this.group;
    this.group = null;
    this.n += 1;
    return { key: `arrival-${this.n}-${userKey(g.users[0])}`, moment: 'arrival', users: g.users, count: g.count, tier: g.tier, holdMs: 5000 };
  }

  get waiting() {
    return !!this.group;
  }

  clear() {
    this.group = null;
  }
}
