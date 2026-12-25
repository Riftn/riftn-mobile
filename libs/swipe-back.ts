/** Distances are points and velocity is points per second. */
export function completesSwipeBack(distance: number, vertical: number, velocity: number, minDistance = 64): boolean {
  'worklet';
  return Math.abs(vertical) <= Math.max(32, minDistance / 2) && distance > Math.abs(vertical) * 2 &&
    (distance >= minDistance || (distance >= 28 && velocity >= 650));
}

/**
 * How many points sideways a back drag needs for each point of drift: 1.5
 * lets a thumb swipe run up to about 33 degrees off horizontal.
 */
export const SWIPE_BACK_SLOPE = 1.5;

/**
 * Whether lifting the finger on a back drag that has already claimed the page
 * goes back. Once the arrow has reached its trigger point, letting go always
 * goes back, however much the finger drifted up or down and however slowly it
 * lifted. Short of it, only a quick sideways flick does.
 */
export function releasesSwipeBack(distance: number, vertical: number, velocity: number, minDistance = 64): boolean {
  'worklet';
  if (distance >= minDistance) return true;
  return distance >= 28 && velocity >= 650 && distance >= Math.abs(vertical) * SWIPE_BACK_SLOPE;
}

/** The leading strip where a drag always means back (the original edge swipe). */
export const SWIPE_BACK_EDGE = 28;
/** Further in, the page is dragged rather than its edge, so it asks for a longer pull. */
export const SWIPE_BACK_PAGE_DISTANCE = 88;

// Native views that own a sideways drag. Android draws a horizontal list as its
// own view class, so a carousel or chip row is told apart from the page.
// A sideways list always keeps the drag, wherever it is scrolled to: Android's
// host tree reports scrollLeft as 0 mid-carousel, so "at its start" let back
// steal every swipe back through a photo gallery and leave the page.
const OWNS_SIDEWAYS = /HorizontalScroll|ViewPager|PagerView|TextInput|Slider|WebView|Picker|SkiaView|SkiaPicture|Canvas/i;

type HostNode = { nodeName?: string; parentNode?: HostNode | null; viewConfig?: { uiViewClassName?: string } };

/**
 * Whether a drag that starts away from the edge, on the touched host view, may
 * go back: true for plain page, false over anything that swipes sideways. Only
 * the views between the touch and `stopAt` (the page itself) are looked at, so
 * what holds the page (tabs, sheets, the app shell) never blocks it. The edge
 * strip still goes back over a sideways list.
 */
export function pageSwipeAllowed(target: unknown, stopAt?: unknown): boolean {
  let node = target as HostNode | null | undefined;
  if (!node || typeof node !== 'object') return false;
  if (!('parentNode' in node)) return true;
  for (let depth = 0; node && node !== stopAt && depth < 60; depth++, node = node.parentNode) {
    const name = node.nodeName || node.viewConfig?.uiViewClassName || '';
    if (OWNS_SIDEWAYS.test(name)) return false;
  }
  return true;
}

/**
 * The interactive edge back, where the page follows the finger instead of
 * waiting for the release. A release finishes leaving when the page is on its
 * way out: most of the way there once the flick is carried on for a moment,
 * or a rightward fling that has clearly started. A flick back toward the edge
 * always cancels, however far the page had come. Same rules as the iOS pop.
 */
const COMMIT_FRACTION = 0.4;
const PROJECTION_SECONDS = 0.12;
const FLING_VELOCITY = 600;
const FLING_MIN_DISTANCE = 24;
const CANCEL_VELOCITY = 250;

/** Let the Home swipe start just inside Android's system-owned back edge too. */
export function completesHomeMenuSwipe(startX: number, distance: number, vertical: number, velocity: number): boolean {
  'worklet';
  return startX >= 0 && startX <= 44 && velocity > -CANCEL_VELOCITY && completesSwipeBack(distance, vertical, velocity);
}

export function settlesSwipeBack(distance: number, velocity: number, width: number): boolean {
  'worklet';
  if (!(width > 0) || !(distance > 0)) return false;
  if (velocity <= -CANCEL_VELOCITY) return false;
  if (velocity >= FLING_VELOCITY && distance >= FLING_MIN_DISTANCE) return true;
  return distance + Math.max(0, velocity) * PROJECTION_SECONDS >= width * COMMIT_FRACTION;
}

/** 0 at rest, 1 once the page has left the screen. */
export function swipeBackProgress(distance: number, width: number): number {
  'worklet';
  if (!(width > 0)) return 0;
  return Math.min(1, Math.max(0, distance / width));
}

/**
 * Settles without passing either end: overshooting the far edge would show a
 * gap, overshooting rest would nudge the page off the left of the screen. The
 * release velocity is handed in on top, so a fast flick keeps its speed.
 */
export const SWIPE_BACK_SPRING = { damping: 26, stiffness: 320, mass: 1, overshootClamping: true } as const;
