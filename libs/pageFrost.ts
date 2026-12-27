import { Animated } from 'react-native';
import { createFrostFollow, type FrostFollow, type HostView } from './frostFollow';

/**
 * Frost for the glass panes of an ordinary page.
 *
 * The feeds hand their rows a FrostFollow themselves. A page is any screen with
 * a scroller and a few panes in it, so here each pane finds the scroller it
 * sits in and all panes of that scroller share one follow. Without this a pane
 * read its place once: one that started below the fold had no blurred
 * wallpaper behind it when it came into view.
 */
type Node = HostView & {
  parentNode?: Node | null;
  tagName?: string;
  /** What React keeps about the view, its props among it. */
  __internalInstanceHandle?: { memoizedProps?: { horizontal?: boolean } | null } | null;
};
type Page = { follow: FrostFollow; panes: number; moved(): void; release(): void };

const pages = new WeakMap<Node, Page>();

const nativeEvents = Animated as unknown as {
  attachNativeEvent(view: unknown, event: string, mapping: object[]): { detach(): void };
};

/**
 * The up and down scroller around a view. Sideways ones carry the same name: on
 * Android what they hold is named apart, an iPhone gives no name away, so there
 * the scroller's own props tell.
 */
export function pageScroller(from: HostView): HostView | null {
  let inside = '';
  for (let node = (from as Node).parentNode; node; node = node.parentNode) {
    const name = node.tagName ?? '';
    if (name === 'RN:ScrollView' && !inside.includes('Horizontal') && !node.__internalInstanceHandle?.memoizedProps?.horizontal) return node;
    inside = name;
  }
  return null;
}

function openPage(scroller: Node): Page {
  const follow = createFrostFollow();
  follow.attach(scroller);
  // Content above a pane can load and push it down. Each drag starts by
  // reading the panes' places again: one call per drag, none while it moves.
  const grabbed = new Animated.Value(0);
  const listener = grabbed.addListener(follow.place);
  const drag = nativeEvents.attachNativeEvent(scroller, 'onScrollBeginDrag', [{ nativeEvent: { contentOffset: { y: grabbed } } }]);
  // A pane that comes, goes or changes size moves the ones under it, and they
  // hear nothing of it: their own box is the same as before. "New members" on
  // Explore moved up when the suggestions above it had nobody to show, and
  // stood on the bare forest until the next drag.
  let frame = 0;
  const page: Page = {
    follow,
    panes: 0,
    moved() {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; follow.place(); });
    },
    release() {
      cancelAnimationFrame(frame);
      drag.detach();
      grabbed.removeListener(listener);
      follow.attach(null);
      pages.delete(scroller);
    },
  };
  pages.set(scroller, page);
  return page;
}

export const pageFrost = {
  /** Null when the pane is not in a scroller: it stays where it is, so it has nothing to follow. */
  add(box: HostView, picture: unknown, settled: () => void) {
    const scroller = pageScroller(box);
    if (!scroller) return null;
    const page = pages.get(scroller) ?? openPage(scroller);
    const pane = page.follow.add(box, picture, settled);
    // The page can already be scrolled when its first pane arrives.
    if (++page.panes === 1) page.follow.settle();
    else page.moved();
    return {
      place() {
        pane.place();
        page.moved();
      },
      remove() {
        pane.remove();
        if (--page.panes === 0) page.release();
        else page.moved();
      },
    };
  },
};
