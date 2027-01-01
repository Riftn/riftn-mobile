/** What happens on a stream, and how a burst of it is put in line. */
import type { Moment, Style } from './config';
import { pose, type Pose } from './motion';
import { clamp01 } from './pen';

export interface RoomUser {
  address?: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
}

/** A room event as either client delivers it. Fields a type does not carry are simply missing. */
export interface RoomEvent {
  type: string;
  user?: RoomUser;
  amount?: number;
  paidAmount?: number;
  message?: string;
  transactionHash?: string;
  planName?: string;
  count?: number;
  recipients?: RoomUser[];
  id?: string;
  text?: string;
  taps?: number;
  test?: boolean;
  /** People who came in and agreed to be announced, and how many more came with them. */
  people?: unknown;
  more?: number;
}

export interface FiredRule {
  ruleId: string;
  user: RoomUser;
  alerts: Array<{ text: string; durationMs: number }>;
  wheels: Array<{ segments: string[]; result: number }>;
}

export const userKey = (u: RoomUser | undefined) => (u?.address || u?.username || u?.displayName || '').toLowerCase();

export interface Notice {
  key: string;
  moment: Moment | 'join' | 'arrival';
  users: RoomUser[];
  /** Everyone in it, including those past the portraits shown. */
  count: number;
  amount?: number;
  message?: string;
  plan?: string;
  /** A rule's own words. */
  text?: string;
  streak?: number;
  holdMs: number;
  /** For an arrival: why this person gets an entrance. */
  tier?: string;
}

const GROUPED = new Set(['follow', 'share', 'join']);
const MAX_WAITING = 8;
export const MAX_FACES = 5;

/**
 * One alert at a time. Alike arrivals waiting their turn are shown together,
 * nothing is shown twice, and when a queue builds the one on screen leaves
 * early. An exit always starts from wherever the entrance had got to.
 */
export class NoticeQueue {
  private waiting: Notice[] = [];
  private seen: string[] = [];
  current: Notice | null = null;
  /** When the current one began to arrive. */
  at = 0;
  private leaveAt = 0;
  private leaveFrom = 1;
  onShow?: (n: Notice, now: number) => void;

  push(n: Notice): boolean {
    if (this.seen.includes(n.key)) return false;
    this.seen.push(n.key);
    if (this.seen.length > 80) this.seen.shift();
    const last = this.waiting[this.waiting.length - 1];
    if (last && GROUPED.has(n.moment) && last.moment === n.moment) {
      const fresh = n.users.filter((u) => !last.users.some((x) => userKey(x) && userKey(x) === userKey(u)));
      last.users = [...last.users, ...fresh].slice(0, MAX_FACES);
      last.count += n.count;
      last.streak = n.streak ?? last.streak;
      return true;
    }
    if (this.waiting.length >= MAX_WAITING) {
      // The smallest thing waiting gives way; a gift is never dropped for a follow.
      const worth = (x: Notice) => (x.moment === 'tip' ? 10 + (x.amount ?? 0) : x.moment === 'subscribe' || x.moment === 'giftSub' ? 9 : 1);
      const least = this.waiting.reduce((a, b) => (worth(b) < worth(a) ? b : a));
      if (worth(least) > worth(n)) return false;
      this.waiting.splice(this.waiting.indexOf(least), 1);
    }
    this.waiting.push(n);
    return true;
  }

  clear() {
    this.waiting = [];
    this.current = null;
  }

  /** Move the line along. Returns how far in the current one is, 0 to 1. */
  step(now: number, enterMs: number, exitMs: number, holdMs?: number): number {
    if (this.current && !this.leaveAt) {
      const hold = holdMs ?? this.current.holdMs;
      const stay = this.waiting.length > 2 ? Math.min(hold, enterMs + 1600) : hold;
      if (now - this.at >= Math.max(enterMs, stay)) {
        this.leaveAt = this.at + Math.max(enterMs, stay);
        // A page that slept through the exit should not play it late.
        if (now - this.leaveAt > exitMs * 4) this.leaveAt = now - exitMs;
        this.leaveFrom = 1;
      }
    }
    if (this.current && this.leaveAt && now - this.leaveAt >= exitMs) {
      this.current = null;
      this.leaveAt = 0;
    }
    if (!this.current) {
      const next = this.waiting.shift();
      if (!next) return 0;
      this.current = next;
      this.at = now;
      this.leaveAt = 0;
      this.onShow?.(next, now);
    }
    if (this.leaveAt) return this.leaveFrom * (1 - clamp01((now - this.leaveAt) / exitMs));
    return clamp01((now - this.at) / enterMs);
  }

  /** Send the current one away now, from wherever it has got to. */
  dismiss(now: number, enterMs: number) {
    if (!this.current || this.leaveAt) return;
    this.leaveFrom = clamp01((now - this.at) / enterMs);
    this.leaveAt = now;
  }

  get leaving() {
    return this.leaveAt > 0;
  }

  get busy() {
    return !!this.current || this.waiting.length > 0;
  }

  get length() {
    return this.waiting.length + (this.current ? 1 : 0);
  }
}

export const poseFor = (s: Style, t: number, leaving: boolean, reduced: boolean): Pose =>
  pose(leaving ? s.exit : s.enter, t, s.ease === 'spring' && leaving ? 'smooth' : s.ease, s.power, reduced);
