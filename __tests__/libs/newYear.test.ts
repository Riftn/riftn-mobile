import { isNewYear, newYearNight } from '../../libs/newYear';
import { newYearSunrise } from '../../libs/newYearSunrise';

it('runs from 31 December to the end of 2 January', () => {
  const days: [Date, boolean][] = [
    [new Date(2026, 11, 30, 23, 59), false],
    [new Date(2026, 11, 31), true],
    [new Date(2027, 0, 2, 23, 59), true],
    [new Date(2027, 0, 3), false],
  ];
  for (const [day, on] of days) expect(isNewYear(day)).toBe(on);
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
