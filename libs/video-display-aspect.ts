type Atom = { type: string; body: number; end: number };

/** The video track's header: whether its display matrix turns it a quarter,
 * and its stored (coded, before the turn) width and height. */
export type Mp4Turn = { turned: boolean; width: number; height: number };

/** Read only the track header and handler; media payload is never decoded. */
export function mp4QuarterTurn(buffer: ArrayBuffer): boolean | null {
  return mp4TrackTurn(buffer)?.turned ?? null;
}

export function mp4TrackTurn(buffer: ArrayBuffer): Mp4Turn | null {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const typeAt = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  const atoms = (start: number, end: number): Atom[] => {
    const result: Atom[] = [];
    for (let at = start; at + 8 <= end;) {
      let size = view.getUint32(at);
      let header = 8;
      if (size === 1) {
        if (at + 16 > end || view.getUint32(at + 8) !== 0) break;
        size = view.getUint32(at + 12);
        header = 16;
      }
      if (size === 0) size = end - at;
      if (size < header) break;
      result.push({ type: typeAt(at + 4), body: at + header, end: Math.min(end, at + size) });
      at += size;
    }
    return result;
  };
  const inspect = (moov: Atom): Mp4Turn | null => {
    for (const track of atoms(moov.body, moov.end).filter(atom => atom.type === 'trak')) {
      const children = atoms(track.body, track.end);
      const media = children.find(atom => atom.type === 'mdia');
      const handler = media && atoms(media.body, media.end).find(atom => atom.type === 'hdlr');
      if (!handler || handler.body + 12 > handler.end || typeAt(handler.body + 8) !== 'vide') continue;
      const header = children.find(atom => atom.type === 'tkhd');
      if (!header || header.body + 4 > header.end) continue;
      const version = bytes[header.body];
      if (version !== 0 && version !== 1) continue;
      const matrix = header.body + (version === 1 ? 52 : 40);
      if (matrix + 44 > header.end) continue;
      const a = view.getInt32(matrix), b = view.getInt32(matrix + 4);
      const c = view.getInt32(matrix + 12), d = view.getInt32(matrix + 16);
      const width = view.getUint32(matrix + 36), height = view.getUint32(matrix + 40);
      if (!width || !height) continue;
      return { turned: a === 0 && d === 0 && b !== 0 && c !== 0, width: width / 65536, height: height / 65536 };
    }
    return null;
  };
  const moov = atoms(0, bytes.length).find(atom => atom.type === 'moov');
  if (moov) return inspect(moov);
  // An unoptimized MP4 keeps moov after mdat. The suffix starts inside mdat,
  // so find a complete moov and validate its child track structure.
  for (let at = 0; at + 8 <= bytes.length; at++) {
    if (bytes[at + 4] !== 109 || bytes[at + 5] !== 111 || bytes[at + 6] !== 111 || bytes[at + 7] !== 118) continue;
    const size = view.getUint32(at);
    if (size < 8 || at + size > bytes.length) continue;
    const result = inspect({ type: 'moov', body: at + 8, end: at + size });
    if (result !== null) return result;
  }
  return null;
}

const rotations = new Map<string, Promise<Mp4Turn | null>>();

function probeTurn(url: string): Promise<Mp4Turn | null> {
  const cached = rotations.get(url);
  if (cached) return cached;
  const request = (async () => {
    for (const range of ['bytes=0-65535', 'bytes=-131072']) {
      const response = await fetch(url, { headers: { Range: range } });
      if (response.status !== 206) return null;
      const result = mp4TrackTurn(await response.arrayBuffer());
      if (result !== null) return result;
    }
    return null;
  })().catch(() => null);
  rotations.set(url, request);
  if (rotations.size > 500) rotations.delete(rotations.keys().next().value!);
  return request;
}

/** Keep the long edge of a compact thumbnail within its original width budget. */
export function compactCoverSize(ratio: number, maxEdge: number) {
  const aspectRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 16 / 9;
  return { width: maxEdge * Math.min(1, aspectRatio), aspectRatio };
}

/** Reuse the rotation probe for a visible replay cover before a player exists. */
export async function replayDisplayAspect(url: string): Promise<number | null> {
  const track = await probeTurn(url);
  if (!track) return null;
  return track.turned ? track.height / track.width : track.width / track.height;
}

/**
 * Whether a size a player reported must be turned a quarter to be upright.
 *
 * A player on the MP4 itself reports the stored size and leaves the display
 * matrix out, so a phone-shot portrait clip reads as landscape. A rendition
 * ladder is usually encoded upright already, and turning its size again laid
 * a landscape video out as portrait (stretched), then jumped back once the
 * next size arrived. With `reported` given, only a size that still matches
 * the file's stored orientation is turned.
 */
export async function videoQuarterTurn(url: string, reported?: { width: number; height: number }): Promise<boolean | null> {
  const turn = await probeTurn(url);
  if (!turn) return null;
  if (!turn.turned) return false;
  if (!reported || !(reported.width > 0) || !(reported.height > 0)) return true;
  return (reported.width > reported.height) === (turn.width > turn.height);
}
