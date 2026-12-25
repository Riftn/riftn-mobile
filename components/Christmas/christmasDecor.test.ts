import { christmasDecorShown, isChristmasDecorSeason } from '../../libs/christmasDecor';
import { snowShape } from '../../libs/snowShape';

describe('Christmas decorations end date', () => {
  it('shows through the last minute of 6 January, local time', () => {
    expect(isChristmasDecorSeason(new Date(2026, 11, 17, 12))).toBe(true);
    expect(isChristmasDecorSeason(new Date(2027, 0, 1))).toBe(true);
    expect(isChristmasDecorSeason(new Date(2027, 0, 6, 23, 59, 30))).toBe(true);
  });

  it('switches itself off from 7 January, with no setting change', () => {
    expect(isChristmasDecorSeason(new Date(2027, 0, 7, 0, 0, 0))).toBe(false);
    expect(isChristmasDecorSeason(new Date(2027, 11, 20))).toBe(false);
    expect(christmasDecorShown(true, new Date(2027, 0, 7))).toBe(false);
  });

  it('needs the switch on, even in season', () => {
    expect(christmasDecorShown(false, new Date(2026, 11, 24))).toBe(false);
    expect(christmasDecorShown(true, new Date(2026, 11, 24))).toBe(true);
  });
});

describe('Snow shape', () => {
  const numbers = (path: string) => path.match(/-?[\d.]+/g)!.map(Number);

  it('covers a square box from side to side and stays inside a rounded one', () => {
    const xs = (path: string) => numbers(path).filter((_, i) => i % 2 === 0);
    expect(Math.min(...xs(snowShape(374, 0, 5.6, 31).body))).toBe(0);
    expect(Math.max(...xs(snowShape(374, 0, 5.6, 31).body))).toBe(374);
    expect(Math.min(...xs(snowShape(374, 16, 8.5, 12).body))).toBeGreaterThan(0);
    expect(Math.max(...xs(snowShape(374, 16, 8.5, 12).body))).toBeLessThan(374);
  });

  it('fits its own height at every size in use', () => {
    for (const [width, radius, depth] of [[28, 7, 3.4], [176, 26, 5], [280, 16, 8.5], [374, 12, 5.6], [1000, 0, 5.6]]) {
      const snow = snowShape(width, radius, depth, 31);
      const ys = numbers(snow.body).filter((_, i) => i % 2 === 1);
      expect(ys.every(Number.isFinite)).toBe(true);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1);
      expect(Math.max(...ys)).toBeLessThanOrEqual(snow.height);
    }
  });
});
