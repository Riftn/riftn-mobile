import { christmasDecorShown, isChristmasDecorSeason } from '../../libs/christmasDecor';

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
