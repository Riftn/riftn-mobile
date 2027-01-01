import { useCallback, useEffect, useLayoutEffect, useMemo, type RefObject } from 'react';
import { useBackdropFrost } from '../libs/backdropFrost';
import { createFrostFollow, useFrostFollowSwitch, type FrostFollow, type HostView } from '../libs/frostFollow';
import { afterListsQuiet, subscribeFeedSettled } from '../libs/scrollActivity';

type ListHandle = { getNativeScrollRef?: () => unknown } | null;

/**
 * Lets a list carry its rows' frosted backs (libs/frostFollow). Give `follow`
 * to FrostFollowContext around the list, and `place` to its layout events.
 */
export function useFrostFollow(listRef: RefObject<unknown>): { follow: FrostFollow | null; place: () => void } {
  const frosted = !!useBackdropFrost();
  const active = useFrostFollowSwitch() && frosted;
  const follow = useMemo(() => (active ? createFrostFollow() : null), [active]);

  // The list can arrive after the first render (a skeleton stands in while it
  // loads) and can be replaced, so look on every render.
  useLayoutEffect(() => {
    if (!follow) return;
    follow.attach(((listRef.current as ListHandle)?.getNativeScrollRef?.() ?? null) as HostView | null);
  });
  useEffect(() => {
    if (!follow) return;
    let cancel: (() => void) | undefined;
    const unsubscribe = subscribeFeedSettled(() => {
      cancel?.();
      cancel = afterListsQuiet(follow.settle);
    });
    return () => {
      unsubscribe();
      cancel?.();
      follow.attach(null);
    };
  }, [follow]);

  const place = useCallback(() => follow?.place(), [follow]);
  return { follow, place };
}
