import { useCallback, useRef, type MutableRefObject } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { PAGE_LEAD } from '../libs/pageLead';

export type AskForMore = MutableRefObject<(() => unknown) | undefined>;

/**
 * For a plain ScrollView whose rows end at a "Load more" button: asks for the
 * next page while the end is still PAGE_LEAD screens away, so a flick never
 * runs into the button. Spread the result on the ScrollView.
 *
 * The list writes how to ask into `more` on every render, and undefined while
 * there is nothing to ask for: no more pages, one on its way, or the last one
 * failed. That last one is what the button is there for.
 */
export function useEndAhead(more: AskForMore, horizontal = false) {
  const seen = useRef({ at: 0, screen: 0, length: 0 });

  const look = useCallback(() => {
    const { at, screen, length } = seen.current;
    const ask = more.current;
    if (!ask || !screen || !length || length - at - screen > screen * PAGE_LEAD) return;
    // Once per render: scrolling reports many times before the list knows its page is on the way.
    more.current = undefined;
    ask();
  }, [more]);

  const onScroll = useCallback(({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const side = horizontal ? 'width' : 'height';
    seen.current = {
      at: nativeEvent.contentOffset[horizontal ? 'x' : 'y'],
      screen: nativeEvent.layoutMeasurement[side],
      length: nativeEvent.contentSize[side],
    };
    look();
  }, [horizontal, look]);
  const onLayout = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    seen.current.screen = nativeEvent.layout[horizontal ? 'width' : 'height'];
    look();
  }, [horizontal, look]);
  const onContentSizeChange = useCallback((width: number, height: number) => {
    seen.current.length = horizontal ? width : height;
    look();
  }, [horizontal, look]);

  return { onScroll, onLayout, onContentSizeChange, scrollEventThrottle: 100 };
}
