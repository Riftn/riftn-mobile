import { shortDay, shortDayTime } from '../../libs/date.util';

describe('short dates', () => {
  beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date(2026, 11, 28, 12)); });
  afterEach(() => { jest.useRealTimers(); });

  it('says the day in words and the year only when it is another one', () => {
    expect(shortDay(new Date(2026, 2, 4))).toBe('Mar 4');
    expect(shortDay(new Date(2025, 2, 4))).toBe('Mar 4, 2025');
    expect(shortDayTime(new Date(2026, 2, 4, 14, 5)).replace(/\s/g, ' ')).toBe('Mar 4, 2:05 PM');
  });

  it('says nothing for a date that is missing or broken', () => {
    expect(shortDay(null)).toBe('');
    expect(shortDay('soon')).toBe('');
  });
});
