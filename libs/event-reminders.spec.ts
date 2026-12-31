jest.mock('./api.client', () => ({ apiClient: {} }));
jest.mock('./wallet-session', () => ({ ensureWalletSession: jest.fn() }));
import { beforeLabel, inTime, toggleMinutes } from './event-reminders';

describe('event reminders', () => {
  it('names a time in the biggest unit that is exact', () => {
    const t = (key: string, { count }: { count: number }) => `${key} ${count}`;
    expect(beforeLabel(10080, t)).toBe('events.beforeWeeks 1');
    expect(beforeLabel(1440, t)).toBe('events.beforeDays 1');
    expect(beforeLabel(180, t)).toBe('events.beforeHours 3');
    expect(beforeLabel(90, t)).toBe('events.beforeMinutes 90');
  });
  it('knows when it is too late for one', () => {
    const start = new Date(100 * 60_000);
    expect(inTime(start, 60, 39 * 60_000)).toBe(true);
    expect(inTime(start, 60, 41 * 60_000)).toBe(false);
    expect(inTime(undefined, 60, 0)).toBe(true);
  });
  it('keeps the longest first and stops at six', () => {
    expect(toggleMinutes([60], 1440)).toEqual([1440, 60]);
    expect(toggleMinutes([1440, 60], 60)).toEqual([1440]);
    expect(toggleMinutes([6, 5, 4, 3, 2, 1], 7)).toEqual([6, 5, 4, 3, 2, 1]);
  });
});
