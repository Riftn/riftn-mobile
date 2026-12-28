import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import type { VideoPlayer } from 'expo-video';

type SampledPlayer = VideoPlayer & {
  sampleShortFrameAsync?: (enabled: boolean) => Promise<boolean | null>;
};

/**
 * The audio clock can advance over a frozen picture. Check the decoder once a
 * second on the active iPhone only. A missing native method or an output that
 * has never supplied a frame is not evidence of a freeze.
 */
export function useShortFrameWatch(player: SampledPlayer, active: boolean, options: {
  wanted: () => boolean;
  onFreeze: (repeated: boolean) => void;
}): void {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    if (!active || Platform.OS !== 'ios' || !player.sampleShortFrameAsync) return;
    let disposed = false;
    let sampling = false;
    let seenFrame = false;
    let missed = 0;
    let previous = NaN;
    const watching = () => !disposed && AppState.currentState === 'active' && latest.current.wanted();
    const sample = async () => {
      if (sampling) return;
      sampling = true;
      try {
        if (!watching() || !player.playing || player.status !== 'readyToPlay') {
          previous = NaN;
          missed = 0;
          return;
        }
        const clock = player.currentTime;
        const delta = clock - previous;
        previous = clock;
        const fresh = await player.sampleShortFrameAsync!(true);
        if (!watching()) return;
        if (fresh == null || fresh) {
          seenFrame = fresh === true;
          missed = 0;
          return;
        }
        // A seek, wrap, or stationary clock belongs to a different recovery path.
        if (!seenFrame || !(delta > 0.05 && delta < 4)) { missed = 0; return; }
        missed++;
        if (missed === 3) latest.current.onFreeze(false);
        if (missed === 6) latest.current.onFreeze(true);
      } catch {
        // A player can be released while the native sample is pending.
        missed = 0;
      } finally {
        sampling = false;
      }
    };
    const timer = setInterval(sample, 1000);
    return () => {
      disposed = true;
      clearInterval(timer);
      try { void player.sampleShortFrameAsync!(false).catch(() => {}); } catch { /* released */ }
    };
  }, [player, active]);
}
