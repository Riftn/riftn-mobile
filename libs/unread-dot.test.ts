import { FLASH_MS, FLASH_OPACITY, FLASH_TIMES, shouldFlash } from './unread-dot';

describe('unread dot', () => {
  it('flashes for the first new item and for increases while already unread', () => {
    expect(shouldFlash(0, 1, true)).toBe(true);
    expect(shouldFlash(4, 9, true)).toBe(true);
  });

  it('stays quiet on mount, focus, setting changes, decreases and read receipts', () => {
    expect(shouldFlash(5, 5, true)).toBe(false);
    expect(shouldFlash(5, 4, true)).toBe(false);
    expect(shouldFlash(5, 0, true)).toBe(false);
    expect(shouldFlash(0, 2, false)).toBe(false);
  });

  it('has three brightness rises, then stays solid', () => {
    expect(FLASH_TIMES).toHaveLength(FLASH_OPACITY.length);
    expect(FLASH_TIMES[0]).toBe(0);
    expect(FLASH_TIMES[FLASH_TIMES.length - 1]).toBe(FLASH_MS);
    expect(FLASH_OPACITY.filter((value, i) => i > 0 && value > FLASH_OPACITY[i - 1])).toHaveLength(3);
    expect(FLASH_OPACITY[FLASH_OPACITY.length - 1]).toBe(1);
  });
});
