import { useEffect, useRef, useState } from 'react';
import { onWeakConnection, stallCounter } from './liveLightCopy';

/** Only count distinct interruptions. A settling seek can emit a second wait. */
export function qualitySession(now = Date.now) {
  const stalls = stallCounter(now);
  let last = -Infinity;
  let stable = 0;
  let triedSource = false;
  return {
    stall() {
      stable = 0;
      if (now() - last < 2000) return false;
      last = now();
      return stalls.note();
    },
    sample(playing: boolean) {
      stable = playing ? stable + 1 : 0;
      return !triedSource && stable >= 18 && stable % 18 === 0;
    },
    upgraded() {
      triedSource = true;
      stalls.reset();
    },
  };
}

/** Keep the original playing during the readiness check. Allow one upgrade
 * after 90 seconds of uninterrupted playback to avoid quality oscillation. */
export function useAutoLight(url: string | null | undefined, onLight: boolean, playing: () => boolean) {
  const [requested, setRequested] = useState<string | null>(null);
  const session = useRef(qualitySession());
  const isPlaying = useRef(playing);
  isPlaying.current = playing;

  useEffect(() => {
    session.current = qualitySession();
    setRequested(null);
    if (!url) return;
    let cancelled = false;
    void Promise.resolve(onWeakConnection()).then((weak) => {
      if (weak && !cancelled) setRequested(url);
    });
    return () => { cancelled = true; };
  }, [url]);

  useEffect(() => {
    if (!url || !onLight || requested !== url) return;
    let cancelled = false;
    let checking = false;
    const timer = setInterval(async () => {
      if (checking || !session.current.sample(isPlaying.current())) return;
      checking = true;
      const weak = await onWeakConnection();
      if (!cancelled && !weak && isPlaying.current()) {
        session.current.upgraded();
        setRequested(null);
      }
      checking = false;
    }, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [url, onLight, requested]);

  return {
    wanted: !!url && requested === url,
    stall: () => {
      if (url && session.current.stall() && !onLight) setRequested(url);
    },
  };
}
