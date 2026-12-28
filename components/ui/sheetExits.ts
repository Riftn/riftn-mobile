/**
 * Drawers on their way out. Every drawer slides itself on Android and stays
 * mounted until it is gone, so one that opens from another first ends the old
 * one's slide: two drawers never cross each other.
 */
export const exiting = new Set<() => void>();

/** End the slide of every drawer still leaving. */
export function finishExits() {
  exiting.forEach((finish) => finish());
}
