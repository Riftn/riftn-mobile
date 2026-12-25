/**
 * Pages hidden behind another page wait their turn when the theme changes.
 *
 * A switch rebuilds a page from nothing (components/common/ScreenErrorFallback),
 * and every open page used to do it in the same breath: Home under Settings,
 * and on Android every bottom-bar page as well. Only the page in view has to
 * be ready when the loading screen lifts. The rest stop drawing, then are
 * built one at a time afterwards, or at once when someone heads back to them.
 */
import { startTransition } from 'react';
import { isSwitchingTheme } from './themeSwitching';

type NavState = { key?: string; type?: string; index: number; routes: { key: string; state?: { key?: string } }[] };
export type PageNavigation = {
  getState: () => NavState | undefined;
  getParent: () => PageNavigation | undefined;
  addListener: (type: any, listener: () => void) => () => void;
};

/** Pages that fill the screen. Sheets and see-through viewers are never here: the page under them shows. */
const solidPages = new Set<string>();
export function notePagePresentation(routeKey: string, presentation: string | undefined): () => void {
  if (presentation && presentation !== 'card') return () => undefined;
  solidPages.add(routeKey);
  return () => { solidPages.delete(routeKey); };
}

export type Cover = 'none' | 'page' | 'tab';
/** What hides a page: a page pushed over it, or another bottom-bar page being the open one. */
export function pageCover(navigation: PageNavigation | undefined, routeKey: string | undefined): Cover {
  let nav = navigation;
  let key = routeKey;
  let cover: Cover = 'none';
  while (nav && key) {
    const state = nav.getState();
    const at = state?.routes.findIndex((route) => route.key === key) ?? -1;
    if (!state || at < 0) return 'none';
    if (state.type === 'tab') {
      if (at !== state.index) return 'tab';
    } else if (state.routes.slice(at + 1, state.index + 1).some((route) => solidPages.has(route.key))) {
      cover = 'page';
    }
    const inside: string | undefined = state.key;
    nav = nav.getParent();
    key = inside ? nav?.getState()?.routes.find((route) => route.state?.key === inside)?.key : undefined;
  }
  return cover;
}

/** Lets the page in view settle, and a person flicking through themes pick another, first. */
const SETTLE_MS = 1200;
/** Between two pages, so touches get in. */
const GAP_MS = 120;
const RETRY_MS = 1500;

type Waiting = { cover: Cover; wake: () => void; asked?: boolean };
const waiting = new Set<Waiting>();
let timer: ReturnType<typeof setTimeout> | null = null;

function schedule(ms: number) {
  if (timer) clearTimeout(timer);
  timer = waiting.size ? setTimeout(next, ms) : null;
}

function next() {
  timer = null;
  if (isSwitchingTheme()) { schedule(SETTLE_MS); return; }
  // The page Back leads to comes first.
  const all = [...waiting];
  const first = all.find((entry) => entry.cover === 'page' && !entry.asked) ?? all.find((entry) => !entry.asked) ?? all[0];
  if (first) wakeNow(first);
}

/**
 * Built as background work: touches and scrolling on the open page keep going
 * in between. The page leaves the line itself once it is on screen. Until then
 * it goes to the back and is asked again: another theme picked while it was
 * being built throws that work away, and a slow page must not hold up the rest.
 */
function wakeNow(entry: Waiting) {
  if (!waiting.delete(entry)) return;
  waiting.add(entry);
  entry.asked = true;
  startTransition(entry.wake);
  schedule(RETRY_MS);
}

/** Call once a page that waited is on screen, so the next one starts. */
export const pageCaughtUp = () => schedule(GAP_MS);

/** Puts a held page in line. `now` moves it to the front; `leave` takes it out. */
export function waitForCatchUp(cover: Cover, wake: () => void): { now: () => void; leave: () => void } {
  const entry: Waiting = { cover, wake };
  waiting.add(entry);
  schedule(SETTLE_MS);
  return {
    now: () => wakeNow(entry),
    leave: () => { waiting.delete(entry); },
  };
}
