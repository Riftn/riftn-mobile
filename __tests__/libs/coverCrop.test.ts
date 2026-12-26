import { fitRatio, heldRatio } from '../../libs/photo-crop';

const shape = (size: { w: number; h: number }, rect: { w: number; h: number }) => (rect.w * size.w) / (rect.h * size.h);

it('starts a cover on the biggest centred crop of its shape, for tall and wide photos', () => {
  for (const size of [{ w: 1000, h: 2000 }, { w: 4000, h: 1000 }, { w: 1500, h: 500 }]) {
    const rect = fitRatio(3, size);
    expect(shape(size, rect)).toBeCloseTo(3);
    expect(Math.max(rect.w, rect.h)).toBeCloseTo(1);
    expect(rect.x * 2 + rect.w).toBeCloseTo(1);
    expect(rect.y * 2 + rect.h).toBeCloseTo(1);
  }
});

it('holds the cover shape whatever was picked, and leaves other photos as they were', () => {
  const size = { w: 1600, h: 900 };
  expect(heldRatio('free', size, 3)).toBe(3);
  expect(heldRatio('free', size)).toBeNull();
  expect(heldRatio('original', size)).toBeCloseTo(16 / 9);
  expect(heldRatio('4:5', size)).toBeCloseTo(0.8);
  expect(fitRatio(null, size)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
});
