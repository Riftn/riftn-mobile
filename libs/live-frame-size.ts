import { knownVideoAspect } from '../hooks/useMediaAspect';

export interface FrameSize { width: number; height: number }

const NONE: FrameSize = { width: 0, height: 0 };
// The ingest names its captures <stream>-<timestamp>. They have the shape of
// the broadcast; a cover the creator uploaded can be any shape.
const CAPTURE = /live\/thumbnails\/[a-f\d]{24}-\d{13}\.(?:jpe?g|png|webp)/i;

export const isLiveCapture = (url?: string | null): boolean => !!url && CAPTURE.test(url);

/**
 * The shape of a broadcast before its video has loaded: a player that already
 * showed it, then the size stored on the stream, then its latest capture.
 */
export function liveFrameSize(
  streamId: string | null | undefined,
  stream: unknown,
  poster: FrameSize,
  posterUrl?: string | null,
): FrameSize {
  const known = streamId ? knownVideoAspect(`live:${streamId}`) : null;
  if (known) return { width: known, height: 1 };
  const { w, h } = (stream as { frameSize?: { w?: number; h?: number } } | null)?.frameSize ?? {};
  if (w && h && w > 0 && h > 0) return { width: w, height: h };
  return poster.width > 0 && poster.height > 0 && isLiveCapture(posterUrl) ? poster : NONE;
}
