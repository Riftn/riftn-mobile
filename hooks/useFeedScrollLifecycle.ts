import { useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { NavigationContext } from '@react-navigation/native';
import type { ScrollViewProps } from 'react-native';
import { setFeedScrolling, subscribeScrollInterruption } from '../libs/scrollActivity';

// Android reports finger lift before momentum starts. Only a lift with no
// following fling should settle here. A held finger has no deadline.
const HANDOFF_MS = 120;
const LOST_MOMENTUM_END_MS = 15_000;

export function useFeedScrollLifecycle(onBegin?: () => void, onSettled?: () => void, active = true, panel = false) {
  const navigation = useContext(NavigationContext);
  const callbacks = useRef({ onBegin, onSettled, active });
  callbacks.current = { onBegin, onSettled, active };
  const owner = useMemo(() => Symbol('list'), []);
  const phase = useRef<'idle' | 'drag' | 'lift' | 'momentum'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const finish = useCallback((notify: boolean) => {
    cancel();
    if (phase.current === 'idle') return;
    phase.current = 'idle';
    setFeedScrolling(false, owner, panel);
    if (notify) callbacks.current.onSettled?.();
  }, [cancel, owner, panel]);
  const settle = useCallback(() => finish(true), [finish]);
  const begin = useCallback(() => {
    // A queued Android momentum callback can arrive after blur cleanup.
    if (!callbacks.current.active || navigation?.isFocused?.() === false) return;
    cancel();
    const started = phase.current === 'idle';
    phase.current = 'drag';
    if (started) {
      setFeedScrolling(true, owner, panel);
      callbacks.current.onBegin?.();
    }
  }, [cancel, owner, panel, navigation]);
  const endDrag = useCallback(() => {
    if (phase.current !== 'drag') return;
    phase.current = 'lift';
    timer.current = setTimeout(settle, HANDOFF_MS);
  }, [settle]);
  const momentumBegin = useCallback(() => {
    if (!callbacks.current.active || phase.current === 'drag') return;
    begin();
    if (phase.current === 'idle') return;
    phase.current = 'momentum';
    timer.current = setTimeout(settle, LOST_MOMENTUM_END_MS);
  }, [begin, settle]);
  const momentumEnd = useCallback(() => {
    // A new finger may already have interrupted the previous fling.
    if (phase.current === 'momentum') settle();
  }, [settle]);
  useEffect(() => {
    if (!active) settle();
  }, [active, settle]);
  useEffect(() => {
    // A screen can stay mounted after a push or tab change, with no end-drag
    // callback. Release just its own owner even while React is frozen.
    const blur = navigation?.addListener?.('blur', settle);
    const off = subscribeScrollInterruption(settle);
    return () => { blur?.(); off(); finish(false); };
  }, [finish, settle, navigation]);
  return { begin, endDrag, momentumBegin, momentumEnd, settle };
}

type Events = Pick<ScrollViewProps, 'onScrollBeginDrag' | 'onScrollEndDrag' | 'onMomentumScrollBegin' | 'onMomentumScrollEnd'>;

/** Keep cache saves out of non-feed gestures without stealing post taps or
 * waking feed subscribers. Preserve the list's own virtualization callbacks. */
export function usePanelScrollEvents(events: Events = {}, active = true): Events {
  const { begin, endDrag, momentumBegin, momentumEnd } = useFeedScrollLifecycle(undefined, undefined, active, true);
  const { onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd } = events;
  return useMemo<Events>(() => ({
    onScrollBeginDrag: e => { begin(); onScrollBeginDrag?.(e); },
    onScrollEndDrag: e => { endDrag(); onScrollEndDrag?.(e); },
    onMomentumScrollBegin: e => { momentumBegin(); onMomentumScrollBegin?.(e); },
    onMomentumScrollEnd: e => { momentumEnd(); onMomentumScrollEnd?.(e); },
  }), [begin, endDrag, momentumBegin, momentumEnd, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd]);
}
