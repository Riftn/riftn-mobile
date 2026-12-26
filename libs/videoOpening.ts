import { useSyncExternalStore } from 'react';
import type { View } from 'react-native';
import type { ImageRef } from 'expo-image';

/**
 * Opening a feed video full screen, as one moving picture.
 *
 * The card and the viewer share one native player, but each draws it in a view
 * of its own. Handing the player over used to drop the card back to its cover
 * at once, bring in a black page with that cover at another size, and only
 * then show the clip where it was. So the card now keeps the frame it was
 * showing until the viewer has one, and the viewer grows out of the card.
 */

/** What a card knows about the picture it is showing. */
export interface CardPicture {
  frame: View | null;
  radius: number;
  /** Height at the foot of the frame taken by the player's controls. */
  bottom: number;
  /** The cover's shape, and the clip's own once a player is on it. */
  cover?: PictureShape;
  clip?: PictureShape & { /** On screen, not still waiting behind the cover. */ showing: boolean; /** The clip's own box, to copy its frame from. */ view?: View | null; };
}
/** Upright width / height, and how it sits in the frame. */
export interface PictureShape { aspect: number | null; fit: 'contain' | 'cover' }

export const emptyCardPicture = (): CardPicture => ({ frame: null, radius: 0, bottom: 0 });

/** Where the viewer grows from: the card's picture box, in window points. */
export interface OpenFrom {
  x: number;
  y: number;
  width: number;
  height: number;
  aspect: number;
  fit: 'contain' | 'cover';
  radius: number;
  showing: boolean;
  /** The very picture a tile on a wall is showing, drawn at the tile's size. */
  picture?: string;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function isOpenFrom(value: any): value is OpenFrom {
  return !!value && [value.x, value.y, value.width, value.height, value.aspect].every(finite)
    && value.width > 0 && value.height > 0 && value.aspect > 0;
}

/** Measured now, or nothing when the card can't say where its picture is. */
export function measureCardPicture(picture: CardPicture, done: (from?: OpenFrom) => void): void {
  const { frame, radius, bottom, clip, cover } = picture;
  const { aspect, fit } = clip?.aspect ? clip : cover ?? { aspect: null, fit: 'cover' as const };
  const showing = !!clip?.showing;
  if (!frame || !aspect) { done(); return; }
  let sent = false;
  const send = (from?: OpenFrom) => {
    if (sent) return;
    sent = true;
    clearTimeout(fallback);
    done(from);
  };
  const fallback = setTimeout(send, 120);
  frame.measureInWindow((x, y, width, full) => {
    const height = full - bottom;
    const from = { x, y, width, height, aspect, fit, radius, showing };
    send(isOpenFrom(from) ? from : undefined);
  });
}

export interface Rect { left: number; top: number; width: number; height: number }

/** The whole clip inside its card, beyond the card's edges where it is cropped. */
export function cardVideoRect(from: OpenFrom): Rect {
  'worklet';
  const byWidth = { width: from.width, height: from.width / from.aspect };
  const byHeight = { width: from.height * from.aspect, height: from.height };
  const size = (byWidth.height >= from.height) === (from.fit === 'cover') ? byWidth : byHeight;
  return { ...size, left: from.x + (from.width - size.width) / 2, top: from.y + (from.height - size.height) / 2 };
}

/** Where a tile's picture lies, and how far it is blown up, once its clip fills a box this wide. */
export function tileInBox(from: OpenFrom, boxWidth: number): { left: number; top: number; scale: number } {
  const clip = cardVideoRect({ ...from, x: 0, y: 0 });
  const scale = boxWidth / clip.width;
  return { left: -clip.left * scale, top: -clip.top * scale, scale };
}

/**
 * The page `amount` of the way open: the window it shows through, and how to
 * move the full page so the clip in it lies where it should. At 0 the clip is
 * exactly on the card's, at 1 the page is the whole screen.
 */
export function openingFrame(amount: number, from: OpenFrom, clip: Rect, screenW: number, screenH: number) {
  'worklet';
  const mix = (a: number, b: number) => a + (b - a) * amount;
  const window = {
    left: mix(from.x, 0), top: mix(from.y, 0), width: mix(from.width, screenW), height: mix(from.height, screenH),
  };
  if (!(clip.width > 0)) return { window, scale: 1, x: 0, y: 0, radius: 0 };
  const card = cardVideoRect(from);
  const scale = mix(card.width / clip.width, 1);
  return {
    window,
    scale,
    x: mix(card.left, clip.left) - clip.left * scale - window.left,
    y: mix(card.top, clip.top) - clip.top * scale - window.top,
    radius: from.radius * (1 - amount),
  };
}

/** Longest a card holds its last frame if the page never reports a picture. */
const HOLD_MS = 2500;
let heldUrl: string | null = null;
let heldFrame: ImageRef | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const set = (url: string | null, frame: ImageRef | null = null) => {
  clearTimeout(timer);
  timer = url ? setTimeout(() => set(null), HOLD_MS) : undefined;
  if (heldUrl === url && heldFrame === frame) return;
  heldUrl = url;
  heldFrame = frame;
  listeners.forEach(listener => listener());
};

/**
 * The card playing `url` keeps its frame on screen while the page opens.
 * `frame` is that same frame for the page to open on, in place of the cover.
 */
export const holdOpeningVideo = (url: string | null | undefined, frame?: ImageRef | null): void => { if (url) set(url, frame); };
/** The page's own picture covers the card now. With a `url`, only if that clip is the one held. */
export const releaseOpeningVideo = (url?: string | null): void => { if (!url || url === heldUrl) set(null); };

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useVideoIsOpening(url: string | null | undefined): boolean {
  const read = () => !!url && heldUrl === url;
  return useSyncExternalStore(subscribe, read, read);
}

/** What the card showed when the page was opened, until the page's own clip is up. */
export function useOpeningFrame(url: string | null | undefined): ImageRef | null {
  const read = () => (url && heldUrl === url ? heldFrame : null);
  return useSyncExternalStore(subscribe, read, read);
}

/** Longest a tap waits for the copied frame. A later one still reaches the page. */
const FRAME_WAIT_MS = 150;

let moving: string | null = null;

/**
 * Open a page on the frame a card is showing, or go back to the card on the
 * frame the page is showing. The clip plays on meanwhile: a card that was
 * paused as its page opens does not start again on return. `copy` makes the
 * picture; null leaves the cover.
 */
export async function openOnFrame(url: string, copy: () => Promise<ImageRef | null>, open: () => void): Promise<void> {
  // A second tap while the page is on its way.
  if (moving === url) return;
  moving = url;
  holdOpeningVideo(url);
  const attach = (frame: ImageRef | null) => { if (frame && heldUrl === url) set(url, frame); };
  await Promise.race([copy().then(attach, () => {}), new Promise(done => setTimeout(done, FRAME_WAIT_MS))]);
  moving = null;
  open();
}
