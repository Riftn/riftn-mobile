/**
 * Back goes where you came from.
 *
 * The menu is a sheet over the page, so a page opened from it sits on the
 * stack above Home and its back went to Home. Tabs opened from the nav bar
 * over a pushed page (Settings) pop that page first, so their back went to
 * Home too. A trip remembers where the jump started; when the page it opened
 * is left with Back (button, swipe or the Android key), the menu opens again,
 * or the page it started from comes back.
 */

export type ReturnOrigin =
  | { kind: "menu" }
  | { kind: "route"; name: string; params?: Record<string, unknown> };

type NavRoute = { key: string; name: string; state?: NavState };
type NavState = { type?: string; index?: number; routes: NavRoute[] };

type Trip = {
  origin: ReturnOrigin;
  /** The page the jump opened; set by the first navigation after arming. */
  target?: string;
  originKey?: string;
  armedAt: number;
};

/** An arm with no navigation behind it (already on that page) goes stale. */
const ARM_WINDOW_MS = 1500;
const BACK_ACTIONS = new Set(["GO_BACK", "POP"]);

let trip: Trip | null = null;
let lastAction: string | null = null;
let lastLeaf: string | undefined;
/** Set when Back brings the menu up again: it shows at once, as it was left. */
let menuRestorePending = false;
/**
 * iPhone: a swipe back from the page the menu opened has started. The page
 * leaves under the finger and Home showed through it until the swipe was
 * over and the menu popped up (Requests: Menu > Build and back). The menu
 * comes up once the page is half way out instead, and goes again if the swipe
 * is let go after that.
 */
let menuPeek = false;
let peekCancelled = false;
/** Set while a page is put back: it was there before, so it has no entrance. */
let puttingBack = false;
const listeners = new Set<() => void>();

export type PageEvent =
  /** The page a tile opened is in place: the menu can go. */
  | { kind: "shown"; key: string }
  /** A swipe back from that page started. */
  | { kind: "back-start"; key: string }
  /** The page is half way out, so it is really leaving: bring the menu up. */
  | { kind: "back-half"; key: string }
  /** That swipe was let go: the page stays, the menu goes. */
  | { kind: "back-cancel"; key: string };
const pageListeners = new Set<(event: PageEvent) => void>();

export function subscribePageEvents(fn: (event: PageEvent) => void): () => void {
  pageListeners.add(fn);
  return () => pageListeners.delete(fn);
}

function emitPage(event: PageEvent) {
  pageListeners.forEach((fn) => fn(event));
}

function emit() {
  listeners.forEach((fn) => fn());
}

export function subscribeReturnTrip(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Whether a trip is still waiting for its page to be left with Back. */
export function returnTripActive(): boolean {
  return trip !== null;
}

/** Peek: the menu is about to be brought back by Back (no slide, same state). */
export function menuRestoreComing(): boolean {
  return menuRestorePending;
}

/** Read once by the menu when it opens: true when Back brought it back. */
export function takeMenuRestore(): boolean {
  const pending = menuRestorePending;
  menuRestorePending = false;
  return pending;
}

/** Whether this action is a Back that may have to put a page back (see onNavigationState). */
export function mayPutPageBack(type: string | undefined): boolean {
  return !!type && BACK_ACTIONS.has(type) && trip?.origin.kind === "route" && !!trip.target;
}

/** Read by the stack's options: a page put back appears at once, as it was. */
export function isPuttingPageBack(): boolean {
  return puttingBack;
}

export function setPuttingPageBack(on: boolean): void {
  puttingBack = on;
}

/** The route key a Back will return from, if any (for swipe-back on tabs). */
export function returnTargetKey(): string | undefined {
  return trip?.target;
}

export function focusedLeafKey(state: NavState | undefined): string | undefined {
  let route = state?.routes?.[state.index ?? 0];
  while (route?.state?.routes?.length) {
    route = route.state.routes[route.state.index ?? 0];
  }
  return route?.key;
}

/**
 * Whether Back from the focused page can still reach `key`: on a stack every
 * route at or under the top counts; on tabs only the focused tab.
 */
export function inBackPath(state: NavState | undefined, key: string): boolean {
  if (!state?.routes?.length) return false;
  const index = state.index ?? 0;
  const routes = state.type === "stack" ? state.routes.slice(0, index + 1) : [state.routes[index]];
  return routes.some((route) => route?.key === key || inBackPath(route?.state, key));
}

export function armReturnTrip(origin: ReturnOrigin, currentLeaf?: string, now = Date.now()): void {
  trip = { origin, originKey: currentLeaf ?? lastLeaf, armedAt: now };
  menuPeek = false;
  emit();
}

/**
 * The app moves on to another page by itself (a tapped notification or link)
 * after closing what was open. That is not a Back, so nothing comes up again.
 */
export function endMenuTrip(): void {
  if (trip?.origin.kind !== "menu") return;
  trip = null;
  menuPeek = false;
  menuRestorePending = false;
  emit();
}

/** The menu trip's page, once it is open. */
export function menuTripTarget(): string | undefined {
  return trip?.origin.kind === "menu" ? trip.target : undefined;
}

/** A page finished sliding in. */
export function notePageShown(key: string): void {
  emitPage({ kind: "shown", key });
}

/**
 * A page started to leave. When it is the menu trip's page and the app has
 * not moved on yet (a Back button or a new page changes the state first), it
 * is the system's swipe back: when the menu comes up, it is as it was left.
 */
export function notePageLeaving(key: string, state: NavState | undefined): boolean {
  if (menuPeek || !key || menuTripTarget() !== key) return false;
  if (focusedLeafKey(state) !== key) return false;
  menuPeek = true;
  menuRestorePending = true;
  emitPage({ kind: "back-start", key });
  return true;
}

/** The leaving page passed the half way mark (see CoveredPageFade). */
export function notePageBackHalf(key: string): void {
  if (!menuPeek || menuTripTarget() !== key) return;
  emitPage({ kind: "back-half", key });
}

/** The swipe back was let go: the page stays and the trip goes on. */
export function notePageBackCancelled(key: string): void {
  if (!menuPeek || menuTripTarget() !== key) return;
  menuPeek = false;
  menuRestorePending = false;
  peekCancelled = true;
  emitPage({ kind: "back-cancel", key });
}

/** Read once by the menu as it closes: true when a let-go swipe closes it. */
export function takePeekCancel(): boolean {
  const cancelled = peekCancelled;
  peekCancelled = false;
  return cancelled;
}

export function noteNavigationAction(type: string | undefined, noop?: boolean): void {
  if (noop || !type) return;
  lastAction = type;
}

/**
 * Called on every navigation state change. Returns the origin to restore when
 * the page a trip opened was just left with Back.
 */
export function onNavigationState(state: NavState | undefined, now = Date.now()): ReturnOrigin | null {
  const leaf = focusedLeafKey(state);
  const previous = lastLeaf;
  const action = lastAction;
  lastLeaf = leaf;
  lastAction = null;
  if (!trip || !leaf || leaf === previous) return null;

  if (!trip.target) {
    if (now - trip.armedAt > ARM_WINDOW_MS || leaf === trip.originKey) {
      trip = null;
    } else {
      trip.target = leaf;
    }
    emit();
    return null;
  }

  const target = trip.target;
  if (previous === target && action && BACK_ACTIONS.has(action)) {
    const origin = trip.origin;
    trip = null;
    // After a swipe the menu is up already and has read this, or the swipe was
    // too quick for it and it still has to come up at once, not slide up late.
    if (origin.kind === "menu" && !menuPeek) menuRestorePending = true;
    menuPeek = false;
    emit();
    // A route trip only needs restoring when that page is gone.
    if (origin.kind === "route" && state && hasRouteNamed(state, origin.name)) return null;
    return origin;
  }
  if (!inBackPath(state, target)) {
    trip = null;
    menuPeek = false;
    emit();
  }
  return null;
}

function hasRouteNamed(state: NavState, name: string): boolean {
  const index = state.index ?? 0;
  const routes = state.type === "stack" ? state.routes.slice(0, index + 1) : [state.routes[index]];
  return routes.some((route) => route?.name === name || (route?.state ? hasRouteNamed(route.state, name) : false));
}

/** Tests only. */
export function resetReturnTrip(): void {
  trip = null;
  lastAction = null;
  lastLeaf = undefined;
  menuRestorePending = false;
  menuPeek = false;
  peekCancelled = false;
  puttingBack = false;
  emit();
}
