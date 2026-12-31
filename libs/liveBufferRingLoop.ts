/**
 * The loop of the live buffering ring, as plain numbers: the Riftn mark's stem
 * lifts out (0.06 to 0.16), the arc's head runs round from the top (to 0.52),
 * its tail catches up (to 0.89) and the stem drops back in (to 1).
 */
export const RING_RADIUS = 25;
/** Starts at the top and runs counter-clockwise, the way the mark's own loader does. */
export const RING_PATH = "M36 11A25 25 0 1 0 36 61A25 25 0 1 0 36 11";
export const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** The longest the running arc gets before its tail starts to catch up. */
export const ARC_LENGTH = RING_LENGTH * 0.84;
export const LOOP_MS = 2000;

export const LIFT_FROM = 0.06;
export const LIFT_TO = 0.16;
export const HEAD_TO = 0.52;
export const TAIL_TO = 0.89;

function ease(x: number) {
  "worklet";
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/** Dash offset for the loop position: grows from the top, then the tail runs round after it. */
export function arcOffset(loop: number) {
  "worklet";
  if (loop <= LIFT_TO) return ARC_LENGTH;
  if (loop <= HEAD_TO) return ARC_LENGTH * (1 - ease((loop - LIFT_TO) / (HEAD_TO - LIFT_TO)));
  return -RING_LENGTH * ease((loop - HEAD_TO) / (TAIL_TO - HEAD_TO));
}

/** How far the stem has lifted out of the mark (0 resting, 1 up on the ring). */
export function stemLift(loop: number) {
  "worklet";
  if (loop < LIFT_FROM) return 0;
  if (loop <= LIFT_TO) return ease((loop - LIFT_FROM) / (LIFT_TO - LIFT_FROM));
  if (loop < TAIL_TO) return 1;
  return 1 - ease((loop - TAIL_TO) / (1 - TAIL_TO));
}
