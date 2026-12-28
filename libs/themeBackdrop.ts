/**
 * Whether the live theme backdrop can be seen.
 *
 * Under a canvas theme every screen is see-through to it, as on web: page
 * fills become a tinted veil over the scene (libs/jsx/shape.js). So it runs
 * whenever the app is in front; a screen that covers it completely can switch
 * it off here while that screen is focused.
 */
let visible = true;
let covers = 0;
const listeners = new Set<() => void>();
const HOLD_MS = 1500;
let held = false;
let holdTimer: ReturnType<typeof setTimeout> | null = null;

export function setThemeBackdropVisible(next: boolean): void {
  if (next === visible) return;
  visible = next;
  notify();
}

/**
 * An opaque screen in front of the scene. Counted, so a screen that closes
 * late cannot wake the scene under the one that opened over it.
 */
export function coverThemeBackdrop(): () => void {
  if (++covers === 1) notify();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--covers === 0) notify();
  };
}

function notify(): void {
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      /* a bad listener must not stop the rest */
    }
  });
}

// Holding the scene freezes its artwork. Its existing pixels are still on
// screen, so frosted cards must stay aligned throughout the gesture.
export function isBackdropOnScreen(): boolean { return visible && !covers; }

export function isThemeBackdropVisible(): boolean {
  return visible && !covers && !held;
}

/**
 * A drag on any home tab holds the scene still for a moment. Every tab reports
 * the start of a drag, but not all of them report the end of the fling that
 * follows, so the hold lapses on its own; each new drag extends it. Page
 * transitions and the menu opening hold it the same way, for their length:
 * a live scene drawing under a sliding page shares the frame budget with it
 * (Horror's stutter between pages).
 */
let heldUntil = 0;
export function holdThemeBackdrop(ms: number = HOLD_MS): void {
  const until = Date.now() + ms;
  // A shorter hold never cuts a longer one short.
  if (held && until <= heldUntil) return;
  heldUntil = until;
  if (holdTimer) clearTimeout(holdTimer);
  holdTimer = setTimeout(() => {
    holdTimer = null;
    held = false;
    notify();
  }, ms);
  if (held) return;
  held = true;
  notify();
}

export function subscribeThemeBackdrop(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
