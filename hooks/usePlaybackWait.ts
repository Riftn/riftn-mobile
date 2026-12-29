import { useEffect, useState } from 'react';
import { toldPlace } from '../libs/playerPlace';

/** A short native loading transition or a moving playhead needs no overlay. */
export function usePlaybackWait(waiting: boolean, source: string | null, clock?: { currentTime: number }) {
  const [visibleFor, setVisibleFor] = useState<string | null>(null);
  useEffect(() => {
    setVisibleFor(null);
    if (!waiting || !source) return;
    const position = () => {
      try { return clock && toldPlace(clock); } catch { return undefined; }
    };
    let previous = position();
    const timer = setInterval(() => {
      const current = position();
      setVisibleFor(current === previous ? source : null);
      previous = current;
    }, 650);
    return () => clearInterval(timer);
  }, [waiting, source, clock]);
  return waiting && !!source && visibleFor === source;
}
