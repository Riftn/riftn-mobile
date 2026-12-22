/**
 * Coin flight: how a tip plays over a live.
 *
 * A glass card says who tipped, how much and what they wrote, and coins leave
 * it for the streamer's picture, so the room sees the money arrive. One set of
 * numbers drives web and app.
 *
 * The size of the tip sets how much of it there is: more coins and a longer
 * stay for a bigger one, never a different animation.
 */

/** Tips from this amount up are the big ones: accent edge, the amount counts up. */
export const COIN_FLIGHT_BIG_FROM = 100_000;

export interface CoinFlightPlan {
  big: boolean;
  /** Coins that make the trip. */
  coins: number;
  /** ms between one coin leaving and the next. */
  stepMs: number;
  /** ms before the first coin leaves, while the card settles. */
  leadMs: number;
  /** ms one coin spends in the air. */
  flightMs: number;
  /** ms the card stays before it starts to leave. */
  holdMs: number;
  /** ms from the tip landing to nothing left on screen. */
  totalMs: number;
}

export const COIN_FLIGHT_ENTER_MS = 280;
export const COIN_FLIGHT_LEAVE_MS = 200;

export function coinFlightPlan(amount: number): CoinFlightPlan {
  const amt = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const big = amt >= COIN_FLIGHT_BIG_FROM;
  // 5 coins for the smallest tip, one more for each step up in size, 16 at most.
  const coins = Math.max(5, Math.min(16, 5 + Math.floor(Math.log10(Math.max(1, amt / 1000)) * 4)));
  const stepMs = big ? 60 : 90;
  const leadMs = 420;
  const flightMs = 720;
  const lastLanding = leadMs + (coins - 1) * stepMs + flightMs;
  const holdMs = Math.max(big ? 3300 : 2700, lastLanding + 500);
  return { big, coins, stepMs, leadMs, flightMs, holdMs, totalMs: holdMs + COIN_FLIGHT_LEAVE_MS + 50 };
}

/** How long the card and its coins stay up, for useTipAnimations. */
export const coinFlightDuration = (amount: number): number => coinFlightPlan(amount).totalMs;

export interface CoinPose {
  x: number;
  y: number;
  /** -1..1, the coin turning on its upright axis. */
  spin: number;
  size: number;
  opacity: number;
}

function inOut(u: number): number {
  'worklet';
  const v = Math.max(0, Math.min(1, u));
  return v < 0.5 ? 2 * v * v : 1 - Math.pow(-2 * v + 2, 2) / 2;
}

function spread(seed: number, slot: number): number {
  'worklet';
  const v = Math.sin(seed * 12.9898 + slot * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Where coin `index` is, `t` (0..1) of the way from the card to the streamer.
 * It arcs out to one side on the way, each coin on a slightly different line.
 */
export function coinPose(index: number, t: number, from: { x: number; y: number }, to: { x: number; y: number }): CoinPose {
  'worklet';
  const u = Math.max(0, Math.min(1, t));
  const p = inOut(u);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const far = Math.sqrt(dx * dx + dy * dy) || 1;
  // Bow out square to the line of travel, a quarter of its length, on the
  // side that leans into the picture: the card sits by the left edge, and a
  // coin bowing the other way would leave the screen.
  const bow = far * 0.26 + (spread(index + 1, 2) - 0.5) * 50;
  const side = -dy >= 0 ? 1 : -1;
  const cx = from.x + dx * 0.5 + (-dy / far) * bow * side;
  const cy = from.y + dy * 0.45 + (dx / far) * bow * side;
  const q = 1 - p;
  return {
    x: q * q * from.x + 2 * q * p * cx + p * p * to.x,
    y: q * q * from.y + 2 * q * p * cy + p * p * to.y,
    spin: Math.cos(u * Math.PI * 3 + index),
    size: 20 - 6 * p,
    opacity: u < 0.08 ? u / 0.08 : u > 0.92 ? 1 - (u - 0.92) / 0.08 : 1,
  };
}
