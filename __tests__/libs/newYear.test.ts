import { isNewYear, newYearFinale } from '../../libs/newYear';

it('runs from 31 December to the end of 2 January', () => {
  const days: [Date, boolean][] = [
    [new Date(2026, 11, 30, 23, 59), false],
    [new Date(2026, 11, 31), true],
    [new Date(2027, 0, 2, 23, 59), true],
    [new Date(2027, 0, 3), false],
  ];
  for (const [day, on] of days) expect(isNewYear(day)).toBe(on);
});

it('fills the sky for the first half minute of the year', () => {
  expect(newYearFinale(new Date(2026, 11, 31, 23, 59, 50))).toEqual({ startsIn: 10_000, endsIn: 40_000 });
  expect(newYearFinale(new Date(2027, 0, 1, 0, 1)).endsIn).toBeLessThan(0);
});
