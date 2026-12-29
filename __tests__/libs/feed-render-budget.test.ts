import { feedDrawDistance, feedRenderBudget } from '../../libs/feed-render-budget';

test('keeps the reversal buffer for ordinary and mixed feeds', () => {
  expect(feedRenderBudget([]).windowSize).toBe(7);
  expect(feedRenderBudget([{ imageUrls: ['a', 'b'] }, {}, {}, {}]).windowSize).toBe(7);
  expect(feedRenderBudget([...Array.from({ length: 4 }, () => ({ imageUrls: ['a', 'b'] })), ...Array.from({ length: 5 }, () => ({}))]).windowSize).toBe(7);
});

test('bounds the bitmap working set when galleries dominate a channel', () => {
  expect(feedRenderBudget([...Array.from({ length: 4 }, () => ({ imageUrls: ['a', 'b', 'c', 'd'] })), ...Array.from({ length: 4 }, () => ({}))])).toEqual({ windowSize: 5, initialRows: 2 });
});

test('limits offscreen Android rendering and restores the active buffer on return', () => {
  const height = 800;
  expect(feedDrawDistance(height, 7, true, true)).toBe(800);
  expect(feedDrawDistance(height, 7, true, false)).toBe(200);
  expect(feedDrawDistance(height, 5, true, true)).toBe(800);
  expect(feedDrawDistance(height, 4, true, true)).toBe(600);
  expect(feedDrawDistance(height, 3, true, true)).toBe(400);
});

test('preserves the original FlashList distances on other platforms', () => {
  expect(feedDrawDistance(800, 7, false, false)).toBe(1200);
  expect(feedDrawDistance(800, 7, false, true)).toBe(1200);
  expect(feedDrawDistance(801, 5, false, true)).toBe(801);
});
