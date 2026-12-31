/**
 * Where two lives sit on screen, watched side by side. Pure sums.
 * The web app mirrors this in `src/lib/live/duo-layout.ts`.
 */

export interface DuoBox { x: number; y: number; w: number; h: number }
export interface DuoRoom {
  /** The chat is under the pictures (an upright screen), not beside them. */
  upright: boolean;
  tiles: [DuoBox, DuoBox];
  chat: DuoBox;
}

const PAD = 12;
const GAP = 8;
/** Most of an upright screen the pictures may take. The rest is chat. */
const UPRIGHT_SHARE = 0.56;

const area = (boxes: DuoBox[]) => boxes.reduce((sum, box) => sum + box.w * box.h, 0);
const shape = (ratio: number) => Math.min(2.4, Math.max(9 / 16, ratio || 16 / 9));

/** Same height, each as wide as its own shape asks: no black bars. */
function row(a: number, b: number, w: number, h: number, gap: number): [DuoBox, DuoBox] {
  const height = Math.min(h, (w - gap) / (a + b));
  const left = (w - (a + b) * height - gap) / 2;
  return [
    { x: left, y: 0, w: a * height, h: height },
    { x: left + a * height + gap, y: 0, w: b * height, h: height },
  ];
}

/** One over the other. The wide one takes the full width, a tall one what is left. */
function column(a: number, b: number, w: number, h: number, gap: number): [DuoBox, DuoBox] {
  const free = h - gap;
  let ha = Math.min(w / a, free / 2);
  let hb = Math.min(w / b, free / 2);
  if (ha < free / 2) hb = Math.min(w / b, free - ha);
  else if (hb < free / 2) ha = Math.min(w / a, free - hb);
  return [
    { x: (w - a * ha) / 2, y: 0, w: a * ha, h: ha },
    { x: (w - b * hb) / 2, y: ha + gap, w: b * hb, h: hb },
  ];
}

const place = (box: DuoBox, x: number, y: number): DuoBox => ({
  x: Math.round(x + box.x), y: Math.round(y + box.y), w: Math.round(box.w), h: Math.round(box.h),
});

/**
 * `inset` is what a notch or a home bar takes off the top and bottom. `keys`
 * is the keyboard's height: the pictures step back for it and the chat, whose
 * box rises on its own, keeps its lines in view.
 */
export function duoLayout(w: number, h: number, ratioA: number, ratioB: number, inset = { top: 0, bottom: 0 }, keys = 0): DuoRoom {
  const a = shape(ratioA);
  const b = shape(ratioB);
  if (w < h * 1.1) {
    const top = inset.top;
    const most = (h - top - keys) * UPRIGHT_SHARE;
    const beside = row(a, b, w, most, 2);
    const stacked = column(a, b, w, most, 2);
    const best = area(stacked) > area(beside) ? stacked : beside;
    const tiles: [DuoBox, DuoBox] = [place(best[0], 0, top), place(best[1], 0, top)];
    const end = Math.max(tiles[0].y + tiles[0].h, tiles[1].y + tiles[1].h);
    return { upright: true, tiles, chat: { x: 0, y: end + 4, w, h: h - end - 4 - Math.max(8, inset.bottom) } };
  }
  const chatW = Math.round(Math.min(380, Math.max(260, w * 0.27)));
  const stageW = w - chatW - PAD * 3;
  const stageH = h - PAD * 2 - inset.top - inset.bottom;
  const beside = row(a, b, stageW, stageH, GAP);
  const stacked = column(a, b, stageW, stageH, GAP);
  const best = area(stacked) > area(beside) ? stacked : beside;
  const top = PAD + inset.top + (stageH - Math.max(best[0].y + best[0].h, best[1].y + best[1].h)) / 2;
  return {
    upright: false,
    tiles: [place(best[0], PAD, top), place(best[1], PAD, top)],
    chat: { x: w - chatW - PAD, y: PAD + inset.top, w: chatW, h: stageH },
  };
}

/** One live on the whole screen, in its own shape. */
export function soloBox(w: number, h: number, ratio: number): DuoBox {
  const r = shape(ratio);
  const width = Math.min(w, h * r);
  const height = width / r;
  return { x: Math.round((w - width) / 2), y: Math.round((h - height) / 2), w: Math.round(width), h: Math.round(height) };
}
