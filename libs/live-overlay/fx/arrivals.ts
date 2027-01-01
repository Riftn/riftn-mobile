/**
 * Entrances for people the creator wants noticed.
 *
 * A join says who somebody is and nothing about whether they subscribe or
 * what level they are, so a tier is only given to someone this stream has
 * shown to have it: a subscription or a gift heard here, a place on the
 * creator's own boards, the creator's list of VIPs, or a moment later the
 * server's word about a viewer who agreed to be announced.
 */
import { LEVEL_STEPS, type Arrivals, type Tier } from './config';
import { MAX_FACES, userKey, type Notice, type RoomUser } from './feed';

export interface Known {
  subscribers: ReadonlySet<string>;
  supporters: ReadonlySet<string>;
  points: ReadonlyMap<string, number>;
}

/** What the server says about somebody who came in and agreed to be announced. */
export interface Shown {
  user?: RoomUser;
  subscriber?: boolean;
  supporter?: boolean;
  /** From 1: the step their points are on. */
  level?: number;
}

/** The fewest points somebody on a level has. */
export const levelFloor = (level: unknown): number => (typeof level === 'number' && level >= 1 ? LEVEL_STEPS[Math.min(LEVEL_STEPS.length, Math.floor(level)) - 1] : 0);

/** A page that lost its connection hears everyone join again. Nobody is announced twice for that, whatever the creator set. */
const AGAIN_MS = 60_000;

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
  private group: { keys: Set<string>; users: RoomUser[]; count: number; tier: Tier; since: number } | null = null;
  private n = 0;

  /** Someone came in. True when they get an entrance, now or with the group. */
  join(user: RoomUser, a: Arrivals, known: Known, now: number): boolean {
    const tier = tierOf(user, a, known);
    if (!tier) return false;
    const key = userKey(user);
    if (this.group?.keys.has(key)) {
      // Already in the group: the second word about them can only raise it.
      this.raise(tier);
      return true;
    }
    const last = this.last.get(key);
    if (last !== undefined && now - last < Math.max(AGAIN_MS, a.cooldownMin * 60_000)) return false;
    this.last.delete(key);
    this.last.set(key, now);
    if (this.last.size > 500) this.last.delete(this.last.keys().next().value as string);
    if (!this.group) this.group = { keys: new Set([key]), users: [user], count: 1, tier, since: now };
    else {
      if (this.group.users.length < MAX_FACES) this.group.users.push(user);
      this.group.keys.add(key);
      this.group.count += 1;
      this.raise(tier);
    }
    return true;
  }

  private raise(tier: Tier) {
    if (this.group && RANK.indexOf(tier) < RANK.indexOf(this.group.tier)) this.group.tier = tier;
  }

  /** Others who came in with the group and are not named. */
  more(n: number) {
    if (this.group && n > 0) this.group.count += Math.min(5000, Math.floor(n));
  }

  /** Whether somebody is being announced, or just was. */
  has(user: RoomUser, now: number): boolean {
    const last = this.last.get(userKey(user));
    return last !== undefined && now - last < AGAIN_MS;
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
