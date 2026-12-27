import { useSyncExternalStore } from 'react';
import { Animated, Platform } from 'react-native';
import { isAnyListScrolling } from './scrollActivity';

/**
 * Moves the frosted wallpaper behind each row of a list with the list's own
 * scroll event, on the UI thread and in the same frame.
 *
 * A row's frost has to stay lined up with the wallpaper while the row travels
 * over it. Reading every row's place on every frame (frostClock) also sent
 * every row through a full layout update on every frame, the biggest cost of
 * a fling under Winter. A row only ever needs `scroll offset - its own place
 * in the list`, and its place changes only when the list lays out again.
 *
 * On iPhone too: there a page's panes kept the piece of wallpaper they were
 * built with, so every row of a long list wore the same stripe.
 */
let on = Platform.OS !== 'web';
const switches = new Set<() => void>();

/** dehub://scroll-tune/frost/follow and /frost/clock, to compare on one phone. */
export function setFrostFollow(next: boolean): void {
  if (next === on) return;
  on = next;
  switches.forEach((fn) => fn());
}
const readSwitch = () => on;
const watchSwitch = (fn: () => void) => {
  switches.add(fn);
  return () => { switches.delete(fn); };
};
export const useFrostFollowSwitch = (): boolean => useSyncExternalStore(watchSwitch, readSwitch, readSwitch);

export type HostView = {
  measure(done: (x: number, y: number, width: number, height: number, pageX: number, pageY: number) => void): void;
  measureLayout(relativeTo: unknown, done: (left: number, top: number, width: number, height: number) => void, failed?: () => void): void;
};

type Row = { place(): number | null; pageY(): number | null; settled(): void };
type AnimatedPropsNode = {
  __attach(): void;
  __makeNative(config?: unknown): void;
  __detach(): void;
  setNativeView(view: unknown): void;
};

const nothing = () => {};

// Left out of React Native's types.
const nativeEvents = Animated as unknown as {
  attachNativeEvent(view: unknown, event: string, mapping: object[]): { detach(): void };
};

/** Both calls answer before they return. Null while the view is not laid out. */
function placeInList(view: HostView, list: HostView): number | null {
  let top: number | null = null;
  view.measureLayout(list, (_left, y, width) => { if (width > 0) top = y; }, nothing);
  return top;
}
function placeOnPage(view: HostView): number | null {
  let top: number | null = null;
  view.measure((_x, _y, width, height, _pageX, pageY) => { if (width > 0 && height > 0) top = pageY; });
  return top;
}

export type FrostFollow = ReturnType<typeof createFrostFollow>;

export function createFrostFollow() {
  const scrolled = new Animated.Value(0);
  // Holds the scroll value on the native side while no row uses it: dropped
  // there, it would come back under a new name the scroll event doesn't know.
  const hold = Animated.add(scrolled, 0) as unknown as AnimatedPropsNode;
  const rows = new Set<Row>();
  let list: HostView | null = null;
  let listTop = 0;
  let events: { detach(): void } | null = null;

  const readListTop = () => {
    const top = list && placeOnPage(list);
    if (top != null) listTop = top;
    return top != null;
  };

  const place = () => {
    if (!readListTop()) return;
    rows.forEach((row) => row.place());
  };

  /** With the list at rest, reads back where it stands and lines everything up again. */
  const settle = () => {
    if (isAnyListScrolling() || !readListTop()) return;
    let found: number | null = null;
    rows.forEach((row) => {
      const inList = row.place();
      const onPage = found == null && inList != null ? row.pageY() : null;
      if (inList != null && onPage != null) found = listTop + inList - onPage;
      row.settled();
    });
    if (found != null) scrolled.setValue(found);
  };

  return {
    place,
    settle,
    attach(next: HostView | null) {
      if (next === list) return;
      events?.detach();
      events = null;
      if (!list) hold.__attach();
      list = next;
      if (!list) {
        hold.__detach();
        return;
      }
      events = nativeEvents.attachNativeEvent(list, 'onScroll', [{ nativeEvent: { contentOffset: { y: scrolled } } }]);
      place();
      settle();
    },
    /** Keeps `picture` (inside `box`) lined up with the page. */
    add(box: HostView, picture: unknown, settled: () => void) {
      const shift = new Animated.Value(0);
      let at: number | null = null;
      const row: Row = {
        place() {
          const inList = list && placeInList(box, list);
          if (inList == null) return null;
          const next = -(listTop + inList);
          if (at === null || Math.abs(next - at) > 0.05) {
            at = next;
            shift.setValue(next);
          }
          return inList;
        },
        pageY: () => placeOnPage(box),
        settled,
      };
      row.place();
      // The node a native-driven view uses, without the component around it:
      // that one re-renders every row each time a scroll ends.
      const { default: AnimatedProps } = require('react-native/Libraries/Animated/nodes/AnimatedProps') as {
        default: new (props: object, onUpdate: () => void) => AnimatedPropsNode;
      };
      const node = new AnimatedProps({ style: { transform: [{ translateY: Animated.add(scrolled, shift) }] } }, nothing);
      node.__attach();
      node.setNativeView(picture);
      node.__makeNative();
      rows.add(row);
      return {
        place: () => { row.place(); },
        remove() {
          rows.delete(row);
          node.__detach();
        },
      };
    },
  };
}
