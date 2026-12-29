/**
 * Which element the remote moves to, by position on screen.
 *
 * The same rules as Android's FocusFinder, so the Samsung app moves the way
 * the Android TV app does: a candidate straight ahead beats a nearer one off
 * to the side, and distance ahead counts far more than distance sideways.
 */
export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const horizontal = (d: Direction) => d === 'left' || d === 'right';

export function isCandidate(from: Box, to: Box, d: Direction): boolean {
  switch (d) {
    case 'left':
      return (from.right > to.right || from.left >= to.right) && from.left > to.left;
    case 'right':
      return (from.left < to.left || from.right <= to.left) && from.right < to.right;
    case 'up':
      return (from.bottom > to.bottom || from.top >= to.bottom) && from.top > to.top;
    case 'down':
      return (from.top < to.top || from.bottom <= to.top) && from.bottom < to.bottom;
  }
}

function inBeam(from: Box, to: Box, d: Direction): boolean {
  return horizontal(d)
    ? to.bottom > from.top && to.top < from.bottom
    : to.right > from.left && to.left < from.right;
}

function fullyAhead(from: Box, to: Box, d: Direction): boolean {
  switch (d) {
    case 'left': return from.left >= to.right;
    case 'right': return from.right <= to.left;
    case 'up': return from.top >= to.bottom;
    case 'down': return from.bottom <= to.top;
  }
}

function ahead(from: Box, to: Box, d: Direction): number {
  switch (d) {
    case 'left': return Math.max(0, from.left - to.right);
    case 'right': return Math.max(0, to.left - from.right);
    case 'up': return Math.max(0, from.top - to.bottom);
    case 'down': return Math.max(0, to.top - from.bottom);
  }
}

function toFarEdge(from: Box, to: Box, d: Direction): number {
  switch (d) {
    case 'left': return Math.max(1, from.left - to.left);
    case 'right': return Math.max(1, to.right - from.right);
    case 'up': return Math.max(1, from.top - to.top);
    case 'down': return Math.max(1, to.bottom - from.bottom);
  }
}

function sideways(from: Box, to: Box, d: Direction): number {
  return horizontal(d)
    ? Math.abs((from.top + from.bottom) / 2 - (to.top + to.bottom) / 2)
    : Math.abs((from.left + from.right) / 2 - (to.left + to.right) / 2);
}

function beamBeats(from: Box, a: Box, b: Box, d: Direction): boolean {
  if (inBeam(from, b, d) || !inBeam(from, a, d)) return false;
  if (!fullyAhead(from, b, d)) return true;
  if (horizontal(d)) return true;
  return ahead(from, a, d) < toFarEdge(from, b, d);
}

const weigh = (from: Box, to: Box, d: Direction) => 13 * ahead(from, to, d) ** 2 + sideways(from, to, d) ** 2;

/** The index of the best candidate, or -1 when there is nothing that way. */
export function findNext(from: Box, boxes: Box[], d: Direction): number {
  let best = -1;
  boxes.forEach((box, i) => {
    if (!isCandidate(from, box, d)) return;
    if (best < 0 || beamBeats(from, box, boxes[best], d)) {
      best = i;
    } else if (!beamBeats(from, boxes[best], box, d) && weigh(from, box, d) < weigh(from, boxes[best], d)) {
      best = i;
    }
  });
  return best;
}
