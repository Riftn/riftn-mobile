/**
 * Split and Delete for post videos. The creator cuts the kept range at the
 * playhead into pieces and can take any piece out; the server joins what is
 * left (user_mint `videoEdits.keep`). Times are seconds in the source file.
 *
 * Same as dehubweb `features/post/lib/video-pieces.ts`.
 *
 * Splits are stored as times, and a taken-out piece as a time inside it, so
 * moving the trim handles afterwards never mixes the pieces up.
 */
export type VideoPiece = [number, number];

/** A piece shorter than this is too short to keep or to split off. */
export const MIN_PIECE_SECONDS = 0.3;
/** Same cap as the server. */
export const MAX_PIECES = 40;

const round = (t: number) => Math.round(t * 100) / 100;

/** The kept range cut at every split inside it. */
export function videoPieces(start: number, end: number, splits?: number[] | null): VideoPiece[] {
  if (!(end > start)) return [];
  const cuts = [...new Set((splits ?? []).filter((t) => t > start + 0.01 && t < end - 0.01).map(round))].sort((a, b) => a - b);
  const edges = [start, ...cuts, end];
  const out: VideoPiece[] = [];
  for (let i = 0; i < edges.length - 1; i++) out.push([edges[i], edges[i + 1]]);
  return out;
}

export function pieceIndexAt(pieces: VideoPiece[], t: number): number {
  if (!pieces.length) return -1;
  const i = pieces.findIndex(([, b]) => t < b);
  return i < 0 ? pieces.length - 1 : i;
}

export function isDropped(piece: VideoPiece, dropped?: number[] | null): boolean {
  return !!dropped?.some((t) => t > piece[0] && t < piece[1]);
}

/** The pieces that stay, in order. */
export function keptPieces(start: number, end: number, splits?: number[] | null, dropped?: number[] | null): VideoPiece[] {
  return videoPieces(start, end, splits).filter((p) => !isDropped(p, dropped));
}

export function keptSeconds(pieces: VideoPiece[]): number {
  return pieces.reduce((s, [a, b]) => s + (b - a), 0);
}

/** A split at t, or null when it would leave a piece too short. */
export function splitAt(start: number, end: number, splits: number[] | undefined, t: number): number[] | null {
  const pieces = videoPieces(start, end, splits);
  const i = pieceIndexAt(pieces, t);
  const p = pieces[i];
  if (!p || pieces.length >= MAX_PIECES) return null;
  if (t - p[0] < MIN_PIECE_SECONDS || p[1] - t < MIN_PIECE_SECONDS) return null;
  return [...(splits ?? []), round(t)].sort((a, b) => a - b);
}

/** Takes piece i out, or puts it back. Never takes out the last kept piece. */
export function toggleDropped(pieces: VideoPiece[], dropped: number[] | undefined, i: number): number[] | undefined {
  const p = pieces[i];
  if (!p) return dropped;
  if (isDropped(p, dropped)) {
    const left = (dropped ?? []).filter((t) => !(t > p[0] && t < p[1]));
    return left.length ? left : undefined;
  }
  const stillKept = pieces.filter((q, k) => k !== i && !isDropped(q, dropped));
  if (!stillKept.length) return dropped;
  return [...(dropped ?? []), round((p[0] + p[1]) / 2)];
}

/** Where playback goes from t: t itself, the next kept piece, or null past the end. */
export function nextKeptTime(pieces: VideoPiece[], t: number): number | null {
  for (const [a, b] of pieces) {
    if (t < a) return a;
    if (t < b) return t;
  }
  return null;
}

/**
 * What the server takes: the kept pieces when there is a gap between them,
 * else nothing (one piece is just a trim). Also the trim range to send.
 */
export function keepPlan(start: number, end: number, splits?: number[] | null, dropped?: number[] | null):
  { keep?: VideoPiece[]; trimStart: number; trimEnd: number } {
  const kept = keptPieces(start, end, splits, dropped);
  if (!kept.length) return { trimStart: start, trimEnd: end };
  // Pieces that touch are one piece.
  const merged: VideoPiece[] = [];
  for (const [a, b] of kept) {
    const last = merged[merged.length - 1];
    if (last && a - last[1] < 0.01) last[1] = b;
    else merged.push([a, b]);
  }
  const trimStart = merged[0][0];
  const trimEnd = merged[merged.length - 1][1];
  return merged.length >= 2 ? { keep: merged.map(([a, b]) => [round(a), round(b)]), trimStart, trimEnd } : { trimStart, trimEnd };
}
