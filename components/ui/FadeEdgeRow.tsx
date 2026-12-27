import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  I18nManager,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import { FADE_WIDTH, resolveEdgeFadeMask, resolveEdgeFadeSides, resolveEdgeFadeWidths, type EdgeFadeSides } from "../../libs/edgeFadeMask";

const FADES_ITSELF = Platform.OS === "android";

/** How much of a row of chips or words dissolves at a side. */
export const CHIP_FADE = 28;

/** A fast flick covers this much before the next pills stand there. */
const NEAR_END = 2000;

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
 *
 * Android fades the scroller itself: a masked row there turned solid black for
 * half a second while its page was leaving.
 */
export const FadeEdgeRow: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** The scroll comes near the end: time to add more (see useReachedRows). */
  onNearEnd?: () => void;
  scrollRef?: React.Ref<ScrollView>;
  /** Where the row opens. */
  contentOffset?: { x: number; y: number };
  /**
   * How much dissolves at a side: longer for picture cards. A row that sets it
   * is masked from its first frame, so its pictures are never mounted twice.
   */
  fadeWidth?: number;
  onRowWidth?: (width: number) => void;
  accessibilityRole?: "tablist";
  accessibilityLabel?: string;
  testID?: string;
  /** The row sits in a list that scrolls sideways or in a sheet. */
  nestedScrollEnabled?: boolean;
}> = memo(({ children, style, contentContainerStyle, onNearEnd, scrollRef, contentOffset, fadeWidth, onRowWidth, accessibilityRole, accessibilityLabel, testID, nestedScrollEnabled }) => {
  const metrics = useRef({ contentWidth: 0, offset: contentOffset?.x ?? 0 });
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [sides, setSides] = useState<EdgeFadeSides>({ start: false, end: false });
  const [widths, setWidths] = useState<{ start: number; end: number }>();

  const sync = useCallback((width: number) => {
    const next = resolveEdgeFadeSides({ ...metrics.current, layoutWidth: width });
    setSides((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
    if (fadeWidth === undefined) return;
    const long = resolveEdgeFadeWidths({ ...metrics.current, layoutWidth: width }, fadeWidth);
    setWidths((prev) => (prev?.start === long.start && prev.end === long.end ? prev : long));
  }, [fadeWidth]);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    setLayoutWidth((prev) => (prev === width ? prev : width));
    sync(width);
    onRowWidth?.(width);
  }, [sync, onRowWidth]);

  const handleContentSizeChange = useCallback((contentWidth: number) => {
    metrics.current.contentWidth = contentWidth;
    sync(layoutWidth);
  }, [sync, layoutWidth]);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    metrics.current = { contentWidth: contentSize.width, offset: contentOffset.x };
    sync(layoutMeasurement.width);
    if (!onNearEnd) return;
    const after = contentSize.width - layoutMeasurement.width - contentOffset.x;
    // Right to left, phones differ on which side counts as zero: either end will do.
    if ((I18nManager.isRTL ? Math.min(after, contentOffset.x) : after) < NEAR_END) onNearEnd();
  }, [sync, onNearEnd]);

  const mask = useMemo(() => resolveEdgeFadeMask(sides, layoutWidth, widths), [sides, layoutWidth, widths]);

  const masked = !FADES_ITSELF && (!!mask || fadeWidth !== undefined);
  const lengths = useMemo(() => {
    if (!FADES_ITSELF) return undefined;
    const left = widths?.start ?? (sides.start ? FADE_WIDTH : 0);
    const right = widths?.end ?? (sides.end ? FADE_WIDTH : 0);
    // Here "start" is where the words start, the mask counts from the left.
    return I18nManager.isRTL ? { start: right, end: left } : { start: left, end: right };
  }, [sides, widths]);

  const row = (
    <ScrollView
      ref={scrollRef}
      horizontal
      directionalLockEnabled
      alwaysBounceVertical={false}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      nestedScrollEnabled={nestedScrollEnabled}
      contentOffset={contentOffset}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      fadingEdgeLength={lengths}
      style={masked ? undefined : style}
      contentContainerStyle={contentContainerStyle}
      onLayout={handleLayout}
      onContentSizeChange={handleContentSizeChange}
      onScroll={handleScroll}
      scrollEventThrottle={32}
    >
      {children}
    </ScrollView>
  );

  if (!masked) return row;

  return (
    <MaskedView
      style={style}
      maskElement={mask ? (
        <LinearGradient
          colors={mask.colors as [string, string, ...string[]]}
          locations={mask.locations as [number, number, ...number[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      ) : <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000000" }]} />}
    >
      {row}
    </MaskedView>
  );
});
FadeEdgeRow.displayName = "FadeEdgeRow";
