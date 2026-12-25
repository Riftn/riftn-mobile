jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({}));
import { drawScratch, scratchTone } from '../../libs/vinyl-scratch-sound';

it('draws a loop with no click where it starts again', () => {
  const loop = drawScratch();
  let step = 0;
  for (let i = 1; i < loop.length; i++) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]));
  expect(Math.abs(loop[0] - loop[loop.length - 1])).toBeLessThanOrEqual(step);
  expect(Math.max(...loop)).toBeLessThanOrEqual(0.81);
  expect(Math.max(...loop)).toBeGreaterThan(0.4);
});

it('is silent at rest, and louder and higher the faster the record turns, either way', () => {
  expect(scratchTone(0).level).toBe(0);
  const [slow, fast] = [scratchTone(2), scratchTone(-10)];
  expect(fast.level).toBeGreaterThan(slow.level);
  expect(fast.rate).toBeGreaterThan(slow.rate);
  // Phones refuse a rate above 2.
  expect(scratchTone(500).rate).toBeLessThanOrEqual(2);
});
