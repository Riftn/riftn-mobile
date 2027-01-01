/**
 * Meet people: one line of new members and suggested people, and the ones
 * already skipped on this phone. Same rules as web src/lib/meet-people.ts.
 */
import type { SuggestedAccount } from '../services/user.service';
import { storage } from './storage';

export interface MeetPerson { user: SuggestedAccount; joinedAt?: string }

const SKIPPED_KEY = 'riftn.meet.skipped';
/** A skip is "not now": the person can come by again after this. */
const SKIP_DAYS = 30;
const MAX_SKIPS = 500;

/** New members and suggestions take turns. Somebody on both lists shows once, as new. */
export function mixPeople(fresh: MeetPerson[], suggested: SuggestedAccount[]): MeetPerson[] {
  const seen = new Set<string>();
  const out: MeetPerson[] = [];
  const newcomers = new Map(fresh.map((person) => [person.user.address.toLowerCase(), person]));
  const add = (person?: MeetPerson) => {
    const key = person?.user.address.toLowerCase();
    if (!person || !key || seen.has(key)) return;
    seen.add(key);
    const known = newcomers.get(key);
    // The suggestion knows more about them (bio, banner, who follows them).
    out.push(known && known !== person ? { ...person, joinedAt: known.joinedAt } : person);
  };
  const richer = new Map(suggested.map((user) => [user.address.toLowerCase(), user]));
  for (let i = 0; i < Math.max(fresh.length, suggested.length); i++) {
    const next = fresh[i];
    add(next && { ...next, user: { ...next.user, ...richer.get(next.user.address.toLowerCase()) } });
    add(suggested[i] && { user: suggested[i] });
  }
  return out;
}

type Skips = Record<string, number>;

export function readSkips(now = Date.now()): Skips {
  try {
    const saved = JSON.parse(storage.getString(SKIPPED_KEY) ?? '{}') as Skips;
    return Object.fromEntries(Object.entries(saved).filter(([, at]) => now - at < SKIP_DAYS * 86_400_000));
  } catch {
    return {};
  }
}

export function saveSkips(skips: Skips): void {
  try {
    const kept = Object.entries(skips).sort((a, b) => b[1] - a[1]).slice(0, MAX_SKIPS);
    storage.set(SKIPPED_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch { /* the skips last for this visit */ }
}

/** Where a let-go card goes: past the line or thrown hard enough. */
export function swipeChoice(offset: number, velocity: number): 'follow' | 'skip' | null {
  if (offset > 110 || (offset > 30 && velocity > 600)) return 'follow';
  if (offset < -110 || (offset < -30 && velocity < -600)) return 'skip';
  return null;
}
