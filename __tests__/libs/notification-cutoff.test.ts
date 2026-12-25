import { clearCutoff } from '../../libs/notification-cutoff';

const now = Date.parse('2026-12-22T15:00:00Z');

describe('how far back Clear all reaches', () => {
  it('is now for older notifications', () => {
    expect(clearCutoff([{ createdAt: '2026-12-22T14:00:00Z', updatedAt: '2026-12-22T14:30:00Z' }], now)).toBe(now);
    expect(clearCutoff([], now)).toBe(now);
  });
  it('covers the newest one when the device clock runs slow', () => {
    expect(clearCutoff([{ createdAt: '2026-12-22T14:00:00Z', updatedAt: '2026-12-22T15:02:00Z' }, { createdAt: 'bad' }], now))
      .toBe(Date.parse('2026-12-22T15:02:00Z'));
  });
});
