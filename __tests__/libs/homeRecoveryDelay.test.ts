import { homeRecoveryDelay } from '../../libs/homeRecoveryDelay';

describe('Home feed recovery', () => {
  it('backs off and continues through extended outages', () => {
    expect([1, 2, 3, 4, 5, 6, 100].map(count => homeRecoveryDelay(true, false, count, 1)))
      .toEqual([3000, 6000, 12000, 24000, 48000, 60000, 60000]);
    expect(homeRecoveryDelay(true, false, 1, 0)).toBe(2400);
  });

  it('stops when results arrive or a valid empty response succeeds', () => {
    expect(homeRecoveryDelay(false, false, 3)).toBe(false);
    expect(homeRecoveryDelay(false, true, 3)).toBe(false);
    expect(homeRecoveryDelay(true, true, 3)).toBe(false);
  });
});
