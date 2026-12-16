import { christmasIntroDue, christmasIntroPlan, isChristmasDay } from '../../libs/christmasIntro';
import { CROSS_GOLD, CROSS_PATH } from './christmasArtwork';
import { christmasDocument } from './christmasDocument';

describe('Christmas intro on the local calendar', () => {
  it('shows the Christmas logo for the whole local 25th only', () => {
    expect(isChristmasDay(new Date(2026, 11, 24, 23, 59, 59, 999))).toBe(false);
    expect(isChristmasDay(new Date(2026, 11, 25))).toBe(true);
    expect(isChristmasDay(new Date(2026, 11, 25, 23, 59, 59, 999))).toBe(true);
    expect(isChristmasDay(new Date(2026, 11, 26))).toBe(false);
    expect(isChristmasDay(new Date(2026, 10, 25))).toBe(false);
    expect(isChristmasDay(new Date(2027, 11, 25))).toBe(true);
  });

  it('keeps the countdown on the spiral until Christmas Eve', () => {
    expect(christmasIntroPlan(new Date(2026, 11, 23, 23, 59))).toEqual({ scene: 'golden-spiral', countdown: true });
  });

  it('flies only on the 24th, from midnight through the end of the day', () => {
    for (const hour of [0, 23]) {
      expect(christmasIntroPlan(new Date(2026, 11, 24, hour))).toEqual({ scene: 'midnight-flyby', countdown: true });
    }
  });

  it('returns to the spiral with the holiday greeting from Christmas Day', () => {
    for (const day of [25, 31]) {
      expect(christmasIntroPlan(new Date(2026, 11, day))).toEqual({ scene: 'golden-spiral', countdown: false });
    }
  });

  it('respects the December gate and device setting', () => {
    expect(christmasIntroDue(new Date(2026, 10, 24), true)).toBe(false);
    expect(christmasIntroDue(new Date(2026, 11, 24), false)).toBe(false);
    expect(christmasIntroDue(new Date(2026, 11, 24), true)).toBe(true);
    expect(christmasIntroDue(new Date(2027, 0, 1), true)).toBe(false);
  });

  it('keeps the artwork offline and handles the translated greeting as text', () => {
    const html = christmasDocument('midnight-flyby', '</canvas><script>untrusted()</script>', true);
    expect(html).toContain("default-src 'none'");
    expect(html).toContain(JSON.stringify(CROSS_PATH));
    expect(html).toContain(JSON.stringify(CROSS_GOLD));
    expect(html).toContain('&lt;/canvas&gt;&lt;script&gt;');
    expect(html).not.toContain('<script>untrusted()');
    expect(html).toContain("playChristmasScene(canvas, 'midnight-flyby', canvas.textContent, true);");
    expect(html).toContain('postMessage("painted")');
  });
});
