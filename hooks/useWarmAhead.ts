import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';

interface WarmOptions {
  /** How far past the picture last drawn to go. */
  ahead?: number;
  /** Pictures asked for together. */
  batch?: number;
  /** Rest before each batch, so the pictures on screen go first. */
  delay?: number;
}

/**
 * Downloads the next pictures of a long list before they are drawn, a few at a
 * time and nearest first. A page of eighty asked for at once held up the ones
 * on screen, which come from the same host, and fetched many nobody reached.
 *
 * `uriOf` gives the picture at an index, or nothing while it isn't worth
 * fetching. Call the answer from `renderItem` with the index being drawn.
 */
export function useWarmAhead(
  count: number,
  uriOf: (index: number) => string | null | undefined,
  { ahead = 60, batch = 20, delay = 0 }: WarmOptions = {},
) {
  const list = useRef({ count, uriOf });
  list.current = { count, uriOf };
  const live = useRef(true);
  const [warm] = useState(() => {
    const asked = new Set<string>();
    let last = 0;
    let running = false;
    const next = () => {
      const urls: string[] = [];
      const end = Math.min(list.current.count, last + ahead);
      for (let i = last; i < end && urls.length < batch; i += 1) {
        const uri = list.current.uriOf(i);
        if (!uri || asked.has(uri)) continue;
        asked.add(uri);
        urls.push(uri);
      }
      return urls;
    };
    const run = async () => {
      if (running) return;
      running = true;
      try {
        for (;;) {
          await new Promise((rest) => setTimeout(rest, delay));
          const urls = live.current ? next() : [];
          if (!urls.length) return;
          await Image.prefetch(urls, 'disk').catch(() => false);
        }
      } finally {
        running = false;
      }
    };
    return {
      run,
      reached: (index: number) => {
        last = index;
        void run();
      },
    };
  });
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  // A new page, or pictures of another size.
  useEffect(() => { void warm.run(); }, [count, uriOf, warm]);
  return warm.reached;
}
