import { rememberAppliedWeight, settleWeight } from '../../libs/known-weight';

describe('known reaction weight', () => {
  it('uses the last weight while the badge is still loading', () => {
    expect(settleWeight('0xA', 1)).toBe(1);
    expect(settleWeight('0xA', 12)).toBe(12);
    expect(settleWeight('0xa', 1)).toBe(12);
  });

  it('takes the server at its word, also when the badge is gone', () => {
    settleWeight('0xb', 5);
    rememberAppliedWeight(1);
    expect(settleWeight('0xb', 1)).toBe(1);
  });

  it('keeps accounts apart and signed out at one', () => {
    settleWeight('0xc', 9);
    expect(settleWeight('0xd', 1)).toBe(1);
    expect(settleWeight(null, 1)).toBe(1);
    rememberAppliedWeight(99);
    expect(settleWeight('0xc', 1)).toBe(9);
  });
});
