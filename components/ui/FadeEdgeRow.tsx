import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import { resolveEdgeFadeMask, resolveEdgeFadeSides, type EdgeFadeSides } from "../../libs/edgeFadeMask";

/**
 * A horizontal pill row whose overflowing edges dissolve the pills themselves.
 *
 * Every row used to be covered by a `transparent → #000000` gradient over its
 * right 24px. A painted strip has to match the surface underneath it: this
 * panel is #09090b, so the strip read as a black box rather than a fade, it sat
 * over rows that don't overflow at all, and it would be an outright black bar
 * on any lighter theme. Masking the row has no colour of its own, so it blends
 * on any background.
 *
 * Only a side that actually has pills hidden past it is faded — a row that
 * fits, or one scrolled to its end, is never clipped.
 */
export const FadeEdgeRow: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
}> = memo(({ children, style, contentContainerStyle }) => {
  const metrics = useRef({ contentWidth: 0, offset: 0 });
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [sides, setSides] = useState<EdgeFadeSides>({ start: false, end: false });

  const sync = useCallback((width: number) => {
    const next = resolveEdgeFadeSides({ ...metrics.current, layoutWidth: width });
    setSides((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    setLayoutWidth((prev) => (prev === width ? prev : width));
    sync(width);
  }, [sync]);

  const handleContentSizeChange = useCallback((contentWidth: number) => {
    metrics.current.contentWidth = contentWidth;
    sync(layoutWidth);
  }, [sync, layoutWidth]);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    metrics.current = { contentWidth: contentSize.width, offset: contentOffset.x };
    sync(layoutMeasurement.width);
  }, [sync]);

  const mask = useMemo(() => resolveEdgeFadeMask(sides, layoutWidth), [sides, layoutWidth]);

  const row = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={mask ? undefined : style}
      contentContainerStyle={contentContainerStyle}
      onLayout={handleLayout}
      onContentSizeChange={handleContentSizeChange}
      onScroll={handleScroll}
      scrollEventThrottle={32}
    >
      {children}
    </ScrollView>
  );

  if (!mask) return row;

  return (
    <MaskedView
      style={style}
      maskElement={
        <LinearGradient
          colors={mask.colors as [string, string, ...string[]]}
          locations={mask.locations as [number, number, ...number[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      }
    >
      {row}
    </MaskedView>
  );
});
FadeEdgeRow.displayName = "FadeEdgeRow";
