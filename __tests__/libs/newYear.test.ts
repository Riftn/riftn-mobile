import { isNewYear, newYearNight } from '../../libs/newYear';
import { newYearSunrise } from '../../libs/newYearSunrise';

it('keeps fireworks off through New Year and in future years', () => {
  expect(isNewYear()).toBe(false);
  expect(isNewYear(new Date(2026, 11, 31))).toBe(false);
  expect(isNewYear(new Date(2027, 0, 1))).toBe(false);
  expect(isNewYear(new Date(2027, 0, 2, 23, 59))).toBe(false);
  expect(isNewYear(new Date(2028, 0, 1))).toBe(false);
});

it('fills the sky from midnight until sunrise', () => {
  const london = newYearSunrise('Europe/London');
  expect(london).toBe(8 * 60);
  expect(newYearNight(new Date(2026, 11, 31, 23, 59, 50), london)).toEqual({ startsIn: 10_000, endsIn: 8 * 3_600_000 + 10_000 });
  expect(newYearNight(new Date(2027, 0, 1, 7, 59), london).endsIn).toBe(60_000);
  expect(newYearNight(new Date(2027, 0, 1, 8, 1), london).endsIn).toBeLessThan(0);
});

it('knows sunrise by time zone, old zone names too', () => {
  expect(newYearSunrise('America/New_York')).toBe(450);
  expect(newYearSunrise('Australia/Sydney')).toBe(360);
  expect(newYearSunrise('Asia/Calcutta')).toBe(newYearSunrise('Asia/Kolkata'));
  expect(newYearSunrise('UTC')).toBe(420);
});
