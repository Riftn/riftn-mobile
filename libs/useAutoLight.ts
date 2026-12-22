import { useEffect, useRef, useState } from 'react';
import { isThermallyConstrained } from '../modules/media-bridge';
import { onWeakConnection, stallCounter } from './liveLightCopy';

const HEAT_CHECK_MS = 15_000;

/** A slow link, or a phone hot enough that the system is already slowing it. */
async function needsLight(): Promise<boolean> {
  return isThermallyConstrained() || onWeakConnection();
}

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
    void needsLight().then((weak) => {
      if (weak && !cancelled) setRequested(url);
    });
    return () => { cancelled = true; };
  }, [url]);

  // A 1080p60 broadcast is most of the work a phone does while watching. Once
  // it runs hot, the lighter picture lets it cool instead of stuttering.
  useEffect(() => {
    if (!url || requested === url) return;
    const timer = setInterval(() => {
      if (isPlaying.current() && isThermallyConstrained()) setRequested(url);
    }, HEAT_CHECK_MS);
    return () => clearInterval(timer);
  }, [url, requested]);

  useEffect(() => {
    if (!url || !onLight || requested !== url) return;
    let cancelled = false;
    let checking = false;
    const timer = setInterval(async () => {
      if (checking || !session.current.sample(isPlaying.current())) return;
      checking = true;
      const weak = await needsLight();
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
