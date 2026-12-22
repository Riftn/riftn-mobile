export const LIVE_REACTION_EMOJI = {
  LIKE: '❤️', HEART: '❤️', CELEBRATE: '🎉', SUPPORT: '✊', LAUGH: '😂',
  HOT: '🔥', HUNDRED: '💯', SAD: '😢', CRY: '😭', POO: '💩', DISLIKE: '👎',
} as const;
export type LiveReactionType = keyof typeof LIVE_REACTION_EMOJI;

export function liveReactionType(value: unknown): LiveReactionType | null {
  if (typeof value !== 'string') return null;
  const key = value.toUpperCase();
  const aliases: Record<string, LiveReactionType> = { LOVE: 'HEART', RESPECT: 'SUPPORT', LOL: 'LAUGH' };
  if (Object.prototype.hasOwnProperty.call(aliases, key)) return aliases[key];
  return Object.prototype.hasOwnProperty.call(LIVE_REACTION_EMOJI, key) ? key as LiveReactionType : null;
}

export interface ReactionParticle {
  id: string;
  type: LiveReactionType;
  expiresAt: number;
  /** Sent by a badge holder: drawn a size up. */
  big?: boolean;
  /** The viewer's own tap: the big one in front. */
  own?: boolean;
  /**
   * What the viewer's own tap is worth when their badge counts it more than
   * once ("+14" for a Megalodon). Rides the reaction into the like counter.
   */
  value?: number;
}

/** How often the room's queue lets more emoji go. */
export const REACTION_STEP_MS = 70;

/**
 * The fountain. Every reaction bursts out of the like button and climbs its
 * own curved path up the side of the picture, so no two take the same line.
 * One set of numbers drives web and app, so it looks the same on every screen.
 *
 * Your own tap is the big one in front: full size, full colour, quick off the
 * button. The room's are smaller and sit at a depth of their own; the far
 * ones are smaller still, a little fainter and slower, which is what makes a
 * busy room read as a crowd rather than a column.
 */
export const REACTION_SIZE_OWN = 38;
/** Width of the lane the reactions climb, on the right edge of the picture. */
export const REACTION_LANE_WIDTH = 120;

/**
 * The lane a particle climbs, in px, measured from the lane's top-left corner
 * with y running down. `fromX`/`fromY` is the point it bursts out of (the
 * like button), which may sit below or beside the lane itself.
 */
export interface FountainLane {
  w: number; h: number; fromX: number; fromY: number;
  /**
   * The like counter, when one is on screen, in the same coordinates. Each
   * reaction rises as usual and is then pulled into it, shrinking and going
   * see-through on the way, as if the counter drew it in.
   */
  toX?: number; toY?: number;
}

export interface ReactionPose {
  /** px from the point it burst out of, positive is right */
  x: number;
  /** px from the point it burst out of, negative is up */
  y: number;
  /** degrees */
  rotate: number;
  scale: number;
  opacity: number;
}

/** 0..1 eased with a gentle start and finish, so nothing snaps. */
function smooth(u: number): number {
  'worklet';
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
}

/** The same 0..1 number for the same particle and slot, on web and app. */
function spread(seed: number, slot: number): number {
  'worklet';
  const v = Math.sin(seed * 12.9898 + slot * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** 0.55 (far) to 1 (near). Your own are always nearest. */
export function fountainDepth(seed: number, own: boolean): number {
  'worklet';
  return own ? 1 : 0.55 + 0.45 * spread(seed, 1);
}

/** Emoji size in px. Badge holders' reactions are drawn a size up. */
export function fountainSize(seed: number, own: boolean, big = false): number {
  'worklet';
  const base = own ? REACTION_SIZE_OWN : Math.round(20 + fountainDepth(seed, false) * 12);
  return big ? base + 6 : base;
}

/** ms from the burst to gone. Far ones take longer over it. */
export function fountainDuration(seed: number, own: boolean): number {
  'worklet';
  if (own) return 1900;
  return Math.round(2100 + (1 - fountainDepth(seed, false)) * 1600 + spread(seed, 2) * 400);
}

/** How far through its climb a reaction is when the like counter starts to pull it. */
export const COUNTER_PULL_FROM = 0.34;

function cubic(a: number, b: number, c: number, d: number, p: number): number {
  'worklet';
  const q = 1 - p;
  return q * q * q * a + 3 * q * q * p * b + 3 * q * p * p * c + p * p * p * d;
}

/** Where a particle sits `t` (0..1) of the way through its climb. */
export function fountainPose(seed: number, own: boolean, t: number, lane: FountainLane): ReactionPose {
  // The app runs this on the UI thread inside an animated style.
  'worklet';
  const u = Math.max(0, Math.min(1, t));
  const depth = fountainDepth(seed, own);
  // Up the lane and a little past where the button sits below it.
  const climb = lane.h * (0.74 + 0.26 * spread(seed, 3)) + Math.max(0, lane.fromY - lane.h);
  const dx = lane.w - 18 - spread(seed, 4) * Math.min(80, lane.w * 0.66) - lane.fromX;
  const bend = (spread(seed, 5) - 0.5) * (own ? 70 : 110);
  const power = own ? 2.4 : 1.9;
  // Quick off the button, easing out as it nears the top.
  const p = 1 - Math.pow(1 - u, power);
  // A gentle side to side drift on the way up, like a heart let go of. It
  // eases in off the button and out again at the top, so it never jumps and
  // ends where the curve ends.
  const swayAmp = (own ? 9 : 6 + spread(seed, 6) * 9) * smooth(u / 0.18) * (1 - smooth((u - 0.6) / 0.4));
  const sway = Math.sin(u * Math.PI * 2 * (0.8 + spread(seed, 7) * 0.5) + spread(seed, 8) * Math.PI * 2) * swayAmp;
  const x = cubic(0, bend * 0.4, dx + bend, dx, p) + sway;
  const y = -cubic(0, climb * 0.38, climb * 0.78, climb, p);
  // Lean into the curve it is on.
  const ahead = 1 - Math.pow(1 - Math.min(1, u + 0.02), power);
  // It leaves the button upright and tips over as the curve takes it.
  const lean = smooth(u / 0.15) * Math.max(-16, Math.min(16, (cubic(0, bend * 0.4, dx + bend, dx, ahead) - (x - sway)) * 14));
  // Swell out of the button, settle, then shrink a little as it fades. Every
  // leg is eased, so there is no corner where the size changes speed at once.
  const scale = u < 0.1 ? 0.45 + 0.8 * (1 - Math.pow(1 - u / 0.1, 3))
    : u < 0.26 ? 1.25 - 0.25 * smooth((u - 0.1) / 0.16)
    : u > 0.7 ? 1 - 0.35 * smooth((u - 0.7) / 0.3)
    : 1;
  const tone = own ? 1 : 0.62 + 0.38 * depth;
  if (lane.toX != null && lane.toY != null) {
    // The pull starts gently part way up and is strongest at the counter.
    const k = u <= COUNTER_PULL_FROM ? 0 : Math.pow((u - COUNTER_PULL_FROM) / (1 - COUNTER_PULL_FROM), 2.4);
    const swell = u < 0.1 ? 0.45 + 0.8 * (1 - Math.pow(1 - u / 0.1, 3))
      : u < 0.26 ? 1.25 - 0.25 * smooth((u - 0.1) / 0.16)
      : 1;
    const arrive = u < 0.05 ? smooth(u / 0.05) : u > 0.94 ? 1 - smooth((u - 0.94) / 0.06) : 1;
    return {
      x: x + (lane.toX - lane.fromX - x) * k,
      y: y + (lane.toY - lane.fromY - y) * k,
      rotate: lean * (1 - k),
      scale: swell * (1 - 0.76 * k),
      opacity: arrive * tone * (1 - 0.8 * smooth(k)),
    };
  }
  const fade = u < 0.05 ? smooth(u / 0.05) : u > 0.66 ? 1 - smooth((u - 0.66) / 0.34) : 1;
  return { x, y, rotate: lean, scale, opacity: fade * tone };
}

/**
 * Taps this close together count as one run, shown as "x5" by the button.
 * A run of one shows nothing: the count only appears from the second tap.
 * Three seconds lets a viewer catch their breath without losing the run.
 */
export const COMBO_GAP_MS = 3000;

/**
 * The most emoji in the air at once. Past about two dozen a phone's lane is a
 * smear rather than applause, and every extra one is another layer to move.
 */
export const MAX_ACTIVE = 28;
/** Keep the queue bounded. Excess hearts use counters, not extra objects. */
export const MAX_PENDING = 48;
/**
 * The most "+14" value tags in the air at once. Each tap gets one, but a
 * hammered button past this keeps only the newest few, so they stay readable.
 */
export const MAX_VALUE_TAGS = 5;

/** The most taps one room message stands for; the server holds the same limit. */
export const MAX_TAPS_PER_MESSAGE = 6;
/** The most emoji one room message releases, badge cluster included. */
export const MAX_PER_MESSAGE = 9;

/** A tap's worth as its tag reads: whole, 2..14, or nothing for a plain tap. */
export function reactionValue(weight: unknown): number | undefined {
  const n = Math.floor(Number(weight));
  return Number.isFinite(n) && n > 1 ? Math.min(14, n) : undefined;
}

/** A small FIFO fountain. Bound both the picture and the backlog during a raid. */
export class ReactionFlowQueue {
  private pending: { type: LiveReactionType; big: boolean }[] = [];
  private hearts = 0;
  private largeHearts = 0;
  private active: ReactionParticle[] = [];
  private sequence = 0;

  /**
   * `taps` is how many likes one room message stands for: a fast thumb's taps
   * travel a few at a time, and each one is its own emoji for everyone
   * watching, not just one per message.
   */
  enqueue(value: unknown, weight = 1, taps = 1): void {
    const type = liveReactionType(value);
    if (!type) return;
    const safeWeight = Number.isFinite(weight) ? Math.max(1, Math.min(14, weight)) : 1;
    const safeTaps = Number.isFinite(taps) ? Math.max(1, Math.min(MAX_TAPS_PER_MESSAGE, Math.floor(taps))) : 1;
    // One tap, one emoji. A badge holder's adds a small cluster on top.
    const extra = safeWeight > 1 ? 1 + Math.floor(Math.log2(safeWeight)) : 0;
    const count = Math.min(MAX_PER_MESSAGE, safeTaps + extra);
    for (let i = 0; i < count; i++) this.pending.push({ type, big: safeWeight > 1 });
    while (this.pending.length > MAX_PENDING) {
      const oldest = this.pending.shift()!;
      if (oldest.type === 'HEART' || oldest.type === 'LIKE') {
        if (oldest.big) this.largeHearts++;
        else this.hearts++;
      }
    }
  }

  /**
   * The viewer's own tap: one emoji up NOW, not in the queue behind the room.
   * Every tap is another one, so holding a finger to the button reads as a
   * stream of applause rather than a trickle that lags the taps. A full lane
   * gives up its oldest (the one already fading at the top) to make room.
   */
  launch(value: unknown, weight = 1, now = Date.now()): boolean {
    const type = liveReactionType(value);
    if (!type) return false;
    const big = Number.isFinite(weight) && weight > 1;
    this.active = this.active.filter(item => item.expiresAt > now);
    if (this.active.length >= MAX_ACTIVE) this.active.shift();
    const seed = ++this.sequence;
    const worth = reactionValue(weight);
    if (worth) {
      // Keep the newest few tags; older taps still fly, just without theirs.
      let tagged = this.active.filter(item => item.value).length;
      this.active = this.active.map(item => {
        if (!item.value || tagged < MAX_VALUE_TAGS) return item;
        tagged -= 1;
        return { ...item, value: undefined };
      });
    }
    this.active.push({ id: String(seed), type, big, own: true, value: worth, expiresAt: now + fountainDuration(seed, true) });
    // A badge holder's tap trails one more, never a backlog of them.
    if (big && this.pending.length < 12) this.pending.push({ type, big });
    return true;
  }

  tick(now: number): ReactionParticle[] {
    this.active = this.active.filter(item => item.expiresAt > now);
    // Drain bursts without allocating a growing list or crowding out local taps.
    const waiting = this.pending.length + this.hearts + this.largeHearts;
    const count = waiting > 24 ? 6 : waiting > 12 ? 3 : 1;
    for (let i = 0; i < Math.min(count, waiting); i++) {
      if (this.active.length >= MAX_ACTIVE) {
        if (waiting <= 12) break;
        const oldest = this.active.findIndex(item => !item.own);
        if (oldest < 0) break;
        this.active.splice(oldest, 1);
      }
      const next = this.largeHearts || this.hearts
        ? { type: 'HEART' as const, big: this.largeHearts > 0 }
        : this.pending.shift()!;
      if (this.largeHearts) this.largeHearts--;
      else if (this.hearts) this.hearts--;
      const seed = ++this.sequence;
      this.active.push({ id: String(seed), type: next.type, big: next.big, expiresAt: now + fountainDuration(seed, false) });
    }
    return [...this.active];
  }

  get busy(): boolean { return this.hearts > 0 || this.largeHearts > 0 || this.pending.length > 0 || this.active.length > 0; }
  remove(id: string): void { this.active = this.active.filter(item => item.id !== id); }
  clear(): void { this.hearts = this.largeHearts = 0; this.pending = []; this.active = []; }
}
