import React, { useContext, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SwipeBackPan } from '../../hooks/useSwipeBack';

/**
 * Wraps a plain React Native ScrollView that sits inside a SwipeBackBoundary.
 * On iOS the scroll view's own pan starts after ~10 pt in any direction and,
 * unless the two are linked, cancels the back pan before it can claim the
 * drag (14 pt off the edge), so the swipe back never fires. Linking them lets
 * the list keep scrolling and the sideways drag still go back.
 */
export default function SwipeBackScroll({ children }: { children: React.ReactElement }) {
  const backPan = useContext(SwipeBackPan);
  const native = useMemo(() => {
    const gesture = Gesture.Native().shouldCancelWhenOutside(false);
    if (backPan) gesture.simultaneousWithExternalGesture(backPan);
    return gesture;
  }, [backPan]);
  return <GestureDetector gesture={native}>{children}</GestureDetector>;
}

/**
 * The same link for a list on a page that is only sometimes given its own
 * swipe back (a post opened from the notifications, the Build page opened from
 * one). Everywhere else iPhone's own page swipe does the work and the list is
 * left alone. Decided once, so the list is never remounted.
 */
export function SwipeBackList({ children }: { children: React.ReactElement }) {
  const backPan = useContext(SwipeBackPan);
  const [linked] = useState(() => Platform.OS === 'ios' && !!backPan);
  return linked ? <SwipeBackScroll>{children}</SwipeBackScroll> : children;
}
