import React, { useContext, useMemo } from 'react';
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
