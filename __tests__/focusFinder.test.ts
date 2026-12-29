import { findNext, type Box } from '../lib/focusFinder';

const box = (left: number, top: number, width = 100, height = 100): Box => ({
  left, top, right: left + width, bottom: top + height,
});

it('moves along a row and stops at its end', () => {
  const row = [box(0, 0), box(120, 0), box(240, 0)];
  expect(findNext(row[0], [row[1], row[2]], 'right')).toBe(0);
  expect(findNext(row[2], [row[0], row[1]], 'right')).toBe(-1);
});

it('picks the tile straight below over a nearer one to the side', () => {
  expect(findNext(box(0, 0), [box(130, 110), box(0, 150)], 'down')).toBe(1);
});

it('goes to the menu, not to a tile of another row scrolled off to the left', () => {
  const menu = box(0, 400, 40, 40);
  const scrolledOff = box(-300, 200);
  expect(findNext(box(200, 380), [scrolledOff, menu], 'left')).toBe(1);
});

it('finds nothing around a target that fills the screen', () => {
  expect(findNext(box(0, 0, 1920, 1080), [box(300, 300)], 'down')).toBe(-1);
});
