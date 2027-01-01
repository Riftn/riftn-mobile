/**
 * How often, how sharp and how lively the overlay in a phone's own broadcast is.
 *
 * Every picture of it is drawn and packed on the same thread that runs the app
 * and its buttons, then carried over to the camera's side. So each one is
 * timed, the next waits until that thread has had its rest, and nothing is
 * ever sent while the last one is still on its way. A phone that is quick gets
 * moving alerts; one that is not gets the same overlay, calmer.
 */

/** Of the app's thread, at most this part goes to the overlay. */
const SHARE = 0.35;
const FASTEST_MS = 66;
const SLOWEST_MS = 400;
/** While nothing moves, this is how soon something new is noticed. */
export const IDLE_MS = 150;
/** Smaller pictures while something moves. What stands still is always sharp. */
const SCALES = [1, 0.8, 0.6] as const;
/** Slower than this is not motion any more, it is a slide show. */
const MOVES_MS = 150;
const TOO_SLOW_MS = 210;
const REST_MS = 20_000;

export class OverlayPace {
  /** What a picture costs the app's thread, and the whole way over, at full size. */
  private work = 0;
  private trip = 0;
  private calmUntil = 0;
  private lively = false;

  /** One picture went over: `work` ms on the app's thread, `trip` ms until it was in place. */
  sent(work: number, trip: number, scale: number, now: number) {
    const size = scale * scale;
    const learn = (old: number, seen: number) => (old ? old * 0.7 + seen * 0.3 : seen);
    this.work = learn(this.work, work / size);
    this.trip = learn(this.trip, trip / size);
    const gap = this.gapAt(SCALES[SCALES.length - 1]);
    if (gap > TOO_SLOW_MS) {
      if (this.lively) this.calmUntil = now + REST_MS;
      this.lively = false;
    } else if (gap <= MOVES_MS && now >= this.calmUntil) this.lively = true;
  }

  /** One did not arrive. The next waits as long as it ever does. */
  failed(now: number) {
    this.lively = false;
    this.calmUntil = now + REST_MS;
  }

  private gapAt(scale: number): number {
    const size = scale * scale;
    return Math.max((this.work * size) / SHARE, this.trip * size);
  }

  /** Whether things may fly, roll and burst, or should simply appear. */
  get moves(): boolean {
    return this.lively;
  }

  /** How large a picture to make, as a share of the video. */
  scale(moving: boolean): number {
    if (!moving) return 1;
    return SCALES.find((s) => this.gapAt(s) <= 100) ?? SCALES[SCALES.length - 1];
  }

  /** From the start of one picture to the start of the next. */
  gap(moving: boolean, scale: number): number {
    return moving ? Math.min(SLOWEST_MS, Math.max(FASTEST_MS, this.gapAt(scale))) : IDLE_MS;
  }
}

/** One look at the overlay: what it shows, in a word, and how to send it. */
export interface Look {
  key: string;
  /** Resolves once the camera's side has it, with what it cost the app's thread. Null when nothing was sent. */
  send: (scale: number) => Promise<number | null>;
  drop?: () => void;
}

/** Two changes closer together than this are one movement, not two events. */
const MOVING_MS = 420;

/**
 * Keep the overlay in the video up to date until the returned function is
 * called. One picture at a time, and none for a look that is already there.
 */
export function keepOverlay(look: (moves: boolean) => Promise<Look | null>, pace = new OverlayPace(), clock: () => number = () => performance.now()): () => void {
  let over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let there = { key: "", scale: 0 };
  let changedAt = -1e9;

  const turn = async () => {
    const began = clock();
    let gap = IDLE_MS;
    let seen: Look | null = null;
    try {
      seen = await look(pace.moves);
      if (over || !seen) return;
      const changed = seen.key !== there.key;
      const moving = changed && began - changedAt < MOVING_MS;
      if (changed) changedAt = began;
      // Once it comes to rest, a picture sent small is sent again in full.
      if (!changed && there.scale === 1) return;
      const scale = pace.scale(moving);
      const drawn = clock() - began;
      const cost = await seen.send(scale);
      if (over) return;
      if (cost !== null) pace.sent(drawn + cost, clock() - began, scale, clock());
      there = { key: seen.key, scale };
      gap = changed ? pace.gap(true, scale) : IDLE_MS;
    } catch {
      // Tried again at the next look.
      pace.failed(clock());
      gap = SLOWEST_MS;
    } finally {
      seen?.drop?.();
      if (!over) timer = setTimeout(() => void turn(), Math.max(16, gap - (clock() - began)));
    }
  };
  void turn();
  return () => {
    over = true;
    clearTimeout(timer);
  };
}
