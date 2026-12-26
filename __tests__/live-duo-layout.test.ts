import { duoLayout, soloBox, type DuoBox } from '../libs/live-duo-layout';

const WIDE = 16 / 9;
const TALL = 9 / 16;
const apart = (a: DuoBox, b: DuoBox) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

describe('duoLayout', () => {
  it('puts two wide lives over each other on a phone, full width', () => {
    const { tiles, upright } = duoLayout(390, 844, WIDE, WIDE);
    expect(upright).toBe(true);
    expect(tiles.map((t) => t.w)).toEqual([390, 390]);
    expect(tiles[1].y).toBeGreaterThan(tiles[0].h);
  });

  it('puts two tall lives next to each other on a phone', () => {
    const { tiles } = duoLayout(390, 844, TALL, TALL);
    expect(tiles[0].y).toBe(tiles[1].y);
    expect(tiles[0].w + tiles[1].w).toBeGreaterThan(380);
  });

  it('keeps the chat beside the pictures on a tablet on its side, at the biggest size that fits', () => {
    const wide = duoLayout(1024, 768, WIDE, WIDE);
    expect(wide.upright).toBe(false);
    expect(wide.tiles[1].y).toBeGreaterThan(wide.tiles[0].h);
    expect(wide.tiles[0].w).toBeGreaterThan(600);
    const tall = duoLayout(1024, 768, TALL, TALL);
    expect(tall.tiles[0].y).toBe(tall.tiles[1].y);
  });

  it('never overlaps or leaves the screen, whatever the shapes and the screen', () => {
    for (const [w, h] of [[320, 568], [360, 740], [390, 844], [390, 460], [768, 1024], [844, 390], [1024, 768], [1440, 900], [2560, 1300]]) {
      for (const a of [WIDE, 4 / 3, 1, TALL]) for (const b of [WIDE, 1, TALL]) {
        const { tiles, chat } = duoLayout(w, h, a, b, { top: 20, bottom: 10 });
        const boxes = [...tiles, chat];
        boxes.forEach((box, i) => {
          expect(box.x).toBeGreaterThanOrEqual(-1);
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.x + box.w).toBeLessThanOrEqual(w + 1);
          expect(box.y + box.h).toBeLessThanOrEqual(h + 1);
          boxes.slice(i + 1).forEach((other) => expect(apart(box, other)).toBe(true));
        });
        tiles.forEach((tile, i) => expect(Math.abs(tile.w / tile.h - [a, b][i])).toBeLessThan(0.06));
      }
    }
  });

  it('steps back for the keyboard so the chat keeps its lines', () => {
    const open = duoLayout(390, 844, WIDE, WIDE, { top: 47, bottom: 34 }, 336);
    expect(844 - 336 - open.chat.y).toBeGreaterThan(180);
  });
});

describe('soloBox', () => {
  it('keeps the shape and sits in the middle', () => {
    expect(soloBox(844, 390, WIDE)).toEqual({ x: 75, y: 0, w: 693, h: 390 });
    expect(soloBox(390, 844, WIDE)).toMatchObject({ x: 0, w: 390 });
  });
});
