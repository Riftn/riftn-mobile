/**
 * Where the reader is inside one section of a longer page: the top of the
 * screen, measured from the top of the section. The page that owns the scroll
 * sets it, and each card reads it without that page having to redraw.
 */
export interface SectionPlace {
  /** Whether a card at `y`, `height` tall, is less than `above` screens over the reader or `below` screens under. */
  near: (y: number, height: number, above: number, below: number) => boolean;
  set: (top: number, viewport: number) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createSectionPlace(): SectionPlace {
  let top = 0;
  let viewport = 0;
  const listeners = new Set<() => void>();
  return {
    // Nothing measured yet: everything counts as near.
    near: (y, height, above, below) =>
      !viewport || (y + height > top - above * viewport && y < top + (1 + below) * viewport),
    set: (nextTop, nextViewport) => {
      // A quarter of a screen at a time is plenty, and scrolling sets it on every frame.
      if (nextViewport === viewport && Math.abs(nextTop - top) < viewport / 4) return;
      top = nextTop;
      viewport = nextViewport;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
