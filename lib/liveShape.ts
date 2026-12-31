/** What the server knows about the picture a live is sending right now. */
export interface LiveCapture {
  frameSize?: { w?: number; h?: number } | null;
  thumbnail?: string | null;
}

/**
 * The true shape of a live, as width / height.
 *
 * A host can share another window at any moment, and the picture then has a
 * new shape while the stream still announces the old one. Some TVs keep
 * drawing in the announced shape, which squashes everything. The server
 * measures every picture it captures, so that size is the one to trust,
 * unless the player saw the shape change after the capture was taken.
 */
export function liveRatio(live: LiveCapture | null | undefined, changedAt: number): number | null {
  const { w, h } = live?.frameSize ?? {};
  if (!w || !h || w <= 0 || h <= 0) return null;
  const capturedAt = Number(live?.thumbnail?.match(/-(\d{13})\.\w+$/)?.[1]) || 0;
  return changedAt && capturedAt <= changedAt ? null : w / h;
}

/** The largest box of that shape that fits the room it has, centred. */
export function fitBox(room: { width: number; height: number }, ratio: number) {
  const width = Math.min(room.width, room.height * ratio);
  const height = width / ratio;
  return { left: (room.width - width) / 2, top: (room.height - height) / 2, width, height };
}
