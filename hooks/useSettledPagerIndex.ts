import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { Platform } from 'react-native';

/**
 * A page counts as landed once it is this close to rest (a share of the page
 * height) and barely moving. The snap's last stretch eases out slowly, and
 * waiting for momentum-end there held every short on its still for a beat.
 */
const LANDED_DISTANCE = 0.03;
/** Page heights per millisecond; a flick passing a page boundary is far faster. */
const LANDED_SPEED = 0.0015;

/** Keep player creation out of a pager's drag and momentum frames. */
export function useSettledPagerIndex(
  commit: (index: number) => void,
  height: number,
  count: number,
  preview?: (offset: number) => void,
) {
  const hasPaged = useRef(false);
  const moving = useRef(false);
  const dragging = useRef(false);
  const latestOffset = useRef(0);
  const lastSample = useRef<{ offset: number; at: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const config = useRef({ commit, height, count, preview });
  config.current = { commit, height, count, preview };
  const landed = useRef<number | null>(null);

  const notify = useCallback((index: number) => {
    // A slow snap, momentum-end and viewability may all report the same
    // landing. Run the Android audio and playback handoff once per swipe.
    if (Platform.OS === 'android' && landed.current === index) return;
    landed.current = index;
    config.current.commit(index);
  }, []);

  const cancel = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  useEffect(() => cancel, [cancel]);

  // Offsets and pending native landings belong to the old page size.
  // Let the viewer realign to the selected short as it does on first layout.
  useLayoutEffect(() => {
    cancel();
    hasPaged.current = false;
    moving.current = false;
    dragging.current = false;
    lastSample.current = null;
  }, [height, cancel]);

  const settle = useCallback((offset: number) => {
    hasPaged.current = true;
    cancel();
    moving.current = false;
    dragging.current = false;
    latestOffset.current = offset;
    const { height, count } = config.current;
    if (height > 0 && count > 0 && Number.isFinite(offset)) {
      notify(Math.max(0, Math.min(count - 1, Math.round(offset / height))));
    }
  }, [cancel, notify]);

  // iOS emits momentum-end for the initial, non-animated scroll as well.
  const settleNative = useCallback((offset: number) => {
    if (!hasPaged.current || (Platform.OS === 'android' && dragging.current)) return false;
    settle(offset);
    return true;
  }, [settle]);

  const trackOffset = useCallback((offset: number) => {
    latestOffset.current = offset;
    const now = Date.now();
    const previous = lastSample.current;
    lastSample.current = { offset, at: now };
    if (!moving.current || dragging.current) return;
    const { height } = config.current;
    if (previous && height > 0 && now > previous.at) {
      const speed = Math.abs(offset - previous.offset) / (now - previous.at) / height;
      const fromRest = Math.abs(offset - Math.round(offset / height) * height) / height;
      if (fromRest <= LANDED_DISTANCE && speed <= LANDED_SPEED) {
        settle(offset);
        return;
      }
    }
    cancel();
    // Some Android releases omit momentum-end after an interrupted snap.
    // Commit only after the native list has stopped producing scroll events.
    timer.current = setTimeout(() => settle(latestOffset.current), 160);
  }, [cancel, settle]);

  const observe = useCallback((offset: number) => {
    trackOffset(offset);
    // ExoPlayer already buffers and paints the first frame while paused.
    // Advancing it silently during the swipe consumes the opening frames
    // before audio can start and makes a canceled preview seek back to zero.
    if (Platform.OS !== 'android') config.current.preview?.(offset);
  }, [trackOffset]);

  const begin = useCallback(() => {
    hasPaged.current = true;
    landed.current = null;
    cancel();
    lastSample.current = null;
    moving.current = true;
    dragging.current = true;
  }, [cancel]);
  const momentum = useCallback(() => {
    // A previous fling can deliver its callbacks under the next finger.
    // A programmatic scroll can also begin after its target is committed.
    if (!hasPaged.current || (Platform.OS === 'android' && (dragging.current || !moving.current))) return false;
    cancel();
    lastSample.current = null;
    moving.current = true;
    dragging.current = false;
    return true;
  }, [cancel]);
  const endDrag = useCallback((offset: number) => {
    if (!hasPaged.current) return;
    cancel();
    latestOffset.current = offset;
    dragging.current = false;
    // Android also allows a release with no momentum-end event. A momentum
    // start cancels this fallback and leaves the landing to settle().
    timer.current = setTimeout(() => settle(latestOffset.current), 160);
  }, [cancel, settle]);
  const candidate = useCallback((index: number) => {
    const { height, count } = config.current;
    if (!hasPaged.current || moving.current || !(height > 0) || index < 0 || index >= count) return;
    // Viewability callbacks lag the snap by at least minimumViewTime. A
    // callback for a passing clip must never steal sound after the landing.
    if (index === Math.round(latestOffset.current / height)) notify(index);
  }, [notify]);

  return { begin, momentum, endDrag, settle, settleNative, candidate, observe, hasPaged };
}
