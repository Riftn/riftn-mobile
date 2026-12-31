/**
 * Layout constants for the floating bottom tab bar.
 *
 * Kept in a leaf module rather than in FloatingBottomTabBar itself: scroll
 * surfaces all over the app need the content inset, and importing it from the
 * tab bar would drag Reanimated, expo-blur, AuthContext and the DM store into
 * every one of their module graphs for the sake of one number.
 */

/** Height of the nav pill itself. */
export const TAB_BAR_PILL_HEIGHT = 52;

/**
 * Bottom content inset every full-screen scroll surface should reserve, so its
 * last row clears the pill instead of ending up unreadable and untappable
 * underneath it. Wider than the pill on purpose: the pill floats clear of the
 * screen edge, and a row that stops flush against it reads as cut off.
 */
export const TAB_BAR_CONTENT_INSET = 96;

/** The strip that brings a put-away bar back. Nothing tappable may sit in it. */
export const TAB_BAR_REVEAL_ZONE = 36;

/**
 * How far a box resting on the bar comes down once the bar has gone: all the
 * way when scrolling hid it, to the top of the bring-back strip when the
 * reader put the bar away by hand.
 */
export function restDrop(bottomInset: number, scrolledAway: number, draggedAway: number): number {
  "worklet";
  const dragged = Math.max(0, bottomInset - TAB_BAR_REVEAL_ZONE) * draggedAway;
  return draggedAway > 0 ? dragged : bottomInset * scrolledAway;
}

/** What a page writes into TabBarHideContext to put the bar away; it hides below -55. */
export const TAB_BAR_HIDDEN = -100;

/** How far the bar's wrapper hangs below the bottom of the screen area. */
export const TAB_BAR_DROP = 12;

/** Android's three-button bar is 48dp tall; the gesture line takes 16-34dp. */
const ANDROID_BUTTONS_MIN = 40;

/** Height of the solid strip behind Android's own buttons, 0 with gestures and on iPhone. */
export function androidButtonStrip(insetBottom: number, os: string): number {
  return os === "android" && insetBottom >= ANDROID_BUTTONS_MIN ? insetBottom : 0;
}

/**
 * Padding under the pill. On Android gesture navigation (an inset of roughly
 * 16-34dp) it clears the whole inset so a tap on the lower part of a tab never
 * starts a system gesture; the 48dp three-button bar and iOS keep the maths
 * the bar was laid out against.
 */
export function tabBarBottomPadding(insetBottom: number, os: string): number {
  const androidGestureNav = os === "android" && insetBottom > 0 && insetBottom < ANDROID_BUTTONS_MIN;
  return androidGestureNav ? insetBottom + 12 : Math.max(os === "android" ? 6 : 2, insetBottom - 22);
}

/** Distance from the bottom of the screen area to the top of the pill. */
export function tabBarPillTop(insetBottom: number, os: string): number {
  return tabBarBottomPadding(insetBottom, os) - TAB_BAR_DROP + TAB_BAR_PILL_HEIGHT;
}
