/**
 * Files a creator brings: pictures, short clips, sounds.
 *
 * A file is judged by its bytes, never by its name or the type it claims.
 * Anything that can carry script (SVG, HTML), anything unreadable and anything
 * large enough to hurt the people watching is turned away before it leaves
 * the creator's device.
 */
export type MediaKind = 'png' | 'webp' | 'gif' | 'webm' | 'mp3' | 'wav' | 'ogg' | 'm4a';

export interface MediaFacts {
  kind: MediaKind;
  mime: string;
  width?: number;
  height?: number;
  animated?: boolean;
  frames?: number;
  alpha?: boolean;
}

export type MediaProblem = 'type' | 'size' | 'dimensions' | 'frames' | 'damaged';

export const MEDIA_LIMITS = {
  /** Bytes. */
  image: 8 * 1024 * 1024,
  clip: 8 * 1024 * 1024,
  sound: 2 * 1024 * 1024,
  /** Pixels along the longer side. */
  side: 1920,
  frames: 240,
  clipSeconds: 15,
  soundSeconds: 12,
} as const;

export const isSound = (k: MediaKind) => k === 'mp3' || k === 'wav' || k === 'ogg' || k === 'm4a';

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u16 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8);
const u24 = (b: Uint8Array, at: number) => u16(b, at) | (b[at + 2] << 16);
const be32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const le32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;

export function inspectMedia(b: Uint8Array): MediaFacts | MediaProblem {
  if (b.length < 32) return 'damaged';
  const facts = read(b);
  if (typeof facts === 'string') return facts;
  const limit = isSound(facts.kind) ? MEDIA_LIMITS.sound : facts.kind === 'webm' ? MEDIA_LIMITS.clip : MEDIA_LIMITS.image;
  if (b.length > limit) return 'size';
  if (facts.width !== undefined && facts.height !== undefined) {
    if (!facts.width || !facts.height) return 'damaged';
    if (Math.max(facts.width, facts.height) > MEDIA_LIMITS.side) return 'dimensions';
  }
  if ((facts.frames ?? 1) > MEDIA_LIMITS.frames) return 'frames';
  return facts;
}

function read(b: Uint8Array): MediaFacts | MediaProblem {
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return png(b);
  if (ascii(b, 0, 6) === 'GIF89a' || ascii(b, 0, 6) === 'GIF87a') return gif(b);
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return webp(b);
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WAVE') return { kind: 'wav', mime: 'audio/wav' };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    // The same container carries Matroska; only the web flavour is taken.
    return ascii(b, 0, Math.min(64, b.length)).includes('webm') ? { kind: 'webm', mime: 'video/webm', animated: true } : 'type';
  }
  if (ascii(b, 0, 4) === 'OggS') return { kind: 'ogg', mime: 'audio/ogg' };
  if (ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return { kind: 'mp3', mime: 'audio/mpeg' };
  if (ascii(b, 4, 4) === 'ftyp' && ascii(b, 8, 3) === 'M4A') return { kind: 'm4a', mime: 'audio/mp4' };
  return 'type';
}

function png(b: Uint8Array): MediaFacts | MediaProblem {
  if (ascii(b, 12, 4) !== 'IHDR') return 'damaged';
  let frames = 1;
  let ended = false;
  for (let at = 8; at + 12 <= b.length; ) {
    const len = be32(b, at);
    const type = ascii(b, at + 4, 4);
    if (type === 'acTL') frames = be32(b, at + 8);
    if (type === 'IEND') {
      ended = true;
      break;
    }
    at += 12 + len;
  }
  if (!ended) return 'damaged';
  return { kind: 'png', mime: 'image/png', width: be32(b, 16), height: be32(b, 20), alpha: b[25] === 4 || b[25] === 6, animated: frames > 1, frames };
}

function gif(b: Uint8Array): MediaFacts | MediaProblem {
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  const skip = (at: number) => {
    while (at < b.length && b[at]) at += b[at] + 1;
    return at + 1;
  };
  let at = 13 + table(b[10]);
  let frames = 0;
  let alpha = false;
  while (at < b.length) {
    if (b[at] === 0x3b) break;
    if (b[at] === 0x21) {
      if (b[at + 1] === 0xf9 && b[at + 3] & 1) alpha = true;
      at = skip(at + 2);
    } else if (b[at] === 0x2c) {
      frames += 1;
      at = skip(at + 11 + table(b[at + 9]));
    } else return 'damaged';
  }
  if (!frames) return 'damaged';
  return { kind: 'gif', mime: 'image/gif', width: u16(b, 6), height: u16(b, 8), animated: frames > 1, frames, alpha };
}

function webp(b: Uint8Array): MediaFacts | MediaProblem {
  if (le32(b, 4) + 8 > b.length + 1) return 'damaged';
  const kind = ascii(b, 12, 4);
  const out = { kind: 'webp', mime: 'image/webp' } as const;
  if (kind === 'VP8X') {
    let frames = 0;
    for (let at = 12; at + 8 <= b.length; ) {
      if (ascii(b, at, 4) === 'ANMF') frames += 1;
      const len = le32(b, at + 4);
      at += 8 + len + (len & 1);
    }
    return { ...out, width: u24(b, 24) + 1, height: u24(b, 27) + 1, alpha: !!(b[20] & 0x10), animated: !!(b[20] & 2), frames: Math.max(1, frames) };
  }
  if (kind === 'VP8L') {
    const bits = le32(b, 21);
    return { ...out, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, alpha: !!((bits >>> 28) & 1), frames: 1 };
  }
  if (kind === 'VP8 ') return { ...out, width: u16(b, 26) & 0x3fff, height: u16(b, 28) & 0x3fff, frames: 1 };
  return 'damaged';
}
