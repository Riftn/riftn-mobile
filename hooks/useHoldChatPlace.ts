import { useCallback, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

/** Scrolled back further than this, the reader is reading, not following. */
const READING_PX = 24;
const KEEP_PLACE = { minIndexForVisible: 0 } as const;

/**
 * An inverted chat list grows from its foot, so every new line pushed whatever
 * the reader had scrolled back to up the screen, under their finger. While they
 * are away from the newest line the list holds their place; at the newest line
 * it is left alone, so new lines still arrive in view.
 */
export function useHoldChatPlace() {
  const [reading, setReading] = useState(false);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setReading(event.nativeEvent.contentOffset.y > READING_PX);
  }, []);
  return { onScroll, scrollEventThrottle: 32, maintainVisibleContentPosition: reading ? KEEP_PLACE : undefined };
}
