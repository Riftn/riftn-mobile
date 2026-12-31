import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

/** Longer than a slow phone takes to draw a cover it has already shown. */
const HOLD_MS = 700;

/**
 * Each tab of a community is a list of its own with its own copy of the cover,
 * and a new copy stays empty until its pictures are drawn: every tab tapped
 * blinked the cover away. One copy stays mounted behind the page and stands in
 * for that moment.
 */
export function useCoverHold(tab: string) {
  const [settled, setSettled] = useState(tab);
  const holding = settled !== tab;
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setSettled(tab), HOLD_MS);
    return () => clearTimeout(timer);
  }, [holding, tab]);
  /** The page is being scrolled: the copy cannot follow, so it goes. */
  const release = useCallback(() => setSettled(tab), [tab]);
  return { holding, release };
}

export default function CoverHold({ shown, children }: React.PropsWithChildren<{ shown: boolean }>) {
  return (
    <View pointerEvents="none" style={styles.rail} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View testID="cover-hold" collapsable={false} style={[styles.cover, { opacity: shown ? 1 : 0 }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { height: 0, zIndex: 2 },
  cover: { position: "absolute", top: 0, left: 0, right: 0 },
});
