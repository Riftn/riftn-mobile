// Three soft rises in brightness, with the last one held until read.
export const FLASH_MS = 1560;
export const FLASH_TIMES = [0, 220, 310, 470, 520, 740, 830, 990, 1040, 1260, FLASH_MS];
export const FLASH_OPACITY = [0.14, 1, 1, 0.14, 0.14, 1, 1, 0.14, 0.14, 1, 1];

export function shouldFlash(previous: number, unread: number, active: boolean) {
  return active && unread > 0 && unread > previous;
}
