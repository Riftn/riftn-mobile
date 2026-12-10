/**
 * Room kept between our own drag targets and the phone's edge swipes.
 *
 * The safe area only says where the status bar and home bar are drawn. The
 * swipes that open Notification Centre / Control Centre (top) and go Home or
 * switch apps (bottom) start a little inside it, so a handle or timeline that
 * sits flush against the safe area still catches the thumb on its way to the
 * system gesture. These gaps sit outside the safe area, and only where the
 * phone has one: a phone with a Home button or a flat edge gets no gap.
 */

/** Below the status bar, before a drawer's grab area starts. */
export const TOP_GESTURE_GAP = 12;
/** Above the home bar, before a timeline or other bottom drag target starts. */
export const BOTTOM_GESTURE_GAP = 16;

/** Gap to keep under the top inset (0 when there is no status bar inset). */
export const topGestureGap = (insetTop: number): number => (insetTop > 0 ? TOP_GESTURE_GAP : 0);

/** Gap to keep above the bottom inset (0 on a phone with no home bar). */
export const bottomGestureGap = (insetBottom: number): number => (insetBottom > 0 ? BOTTOM_GESTURE_GAP : 0);
