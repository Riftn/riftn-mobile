import { formatCount, tokenAmount } from '../lib/format';

describe('formatCount', () => {
  it('reads short like web and the app', () => {
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1200)).toBe('1.2K');
    expect(formatCount(12_345)).toBe('12.3K');
    expect(formatCount(999_950)).toBe('1M');
    expect(formatCount(3_400_000)).toBe('3.4M');
    expect(formatCount(null)).toBe('0');
  });
});

describe('tokenAmount', () => {
  it('keeps money exact', () => {
    expect(tokenAmount(25_000)).toBe('25,000');
    expect(tokenAmount(500)).toBe('500');
  });
});
