export interface FrameSize { width: number; height: number }

const NONE: FrameSize = { width: 0, height: 0 };
// The ingest names its captures <stream>-<timestamp>. They have the shape of
// the broadcast; a cover the creator uploaded can be any shape.
const CAPTURE = /live\/thumbnails\/[a-f\d]{24}-(\d{13})\.(?:jpe?g|png|webp)/i;

export const isLiveCapture = (url?: string | null): boolean => !!url && CAPTURE.test(url);

// A broadcast can turn, or share another window, at any time. So its shape is
// kept with the moment it was seen, until the app closes: a shape saved for
// longer opened a wide live tall because it was tall the last time.
const seenShapes = new Map<string, { ratio: number; at: number }>();
const MAX_SEEN = 200;

/** Any player that shows a broadcast teaches the next one its shape. */
export function rememberLiveShape(streamId: string, ratio: number): void {
  if (!Number.isFinite(ratio) || ratio <= 0) return;
  seenShapes.delete(streamId);
  seenShapes.set(streamId, { ratio, at: Date.now() });
  if (seenShapes.size > MAX_SEEN) seenShapes.delete(seenShapes.keys().next().value!);
}

export const seenLiveShape = (streamId: string): number | null => seenShapes.get(streamId)?.ratio ?? null;

/**
 * The shape of a broadcast before its video has loaded: what a player or the
 * ingest saw last, then the picture of its latest capture.
 */
export function liveFrameSize(
  streamId: string | null | undefined,
  stream: unknown,
  poster: FrameSize,
  posterUrl?: string | null,
): FrameSize {
  const known = streamId ? seenShapes.get(streamId) : undefined;
  const { frameSize, thumbnail } = (stream ?? {}) as { frameSize?: { w?: number; h?: number }; thumbnail?: string };
  const { w, h } = frameSize ?? {};
  const stored = w && h && w > 0 && h > 0 ? { width: w, height: h } : null;
  const capturedAt = Number(thumbnail?.match(CAPTURE)?.[1]) || 0;
  if (known && !(stored && capturedAt > known.at)) return { width: known.ratio, height: 1 };
  if (stored) return stored;
  return poster.width > 0 && poster.height > 0 && isLiveCapture(posterUrl) ? poster : NONE;
}

/** The size a finished live's replay plays at, as width / height. */
export function replayRatio(stream: unknown): number | null {
  const { w, h } = (stream as { recording?: { size?: { w?: number; h?: number } | null } } | null)?.recording?.size ?? {};
  return w && h && w > 0 && h > 0 ? w / h : null;
}
