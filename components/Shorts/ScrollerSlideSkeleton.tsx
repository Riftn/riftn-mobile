import React from "react";
import { StyleSheet, View } from "react-native";

const BLOCK = "#232326";

/**
 * The Scroller theme's Home while its first slides load: the black slide with
 * the author lines and action rail where the real slide puts them, so the
 * first post lands without the screen changing shape. Matches the web
 * placeholder (ScrollerSkeleton). Static: no endless animation on phones.
 */
export function ScrollerSlideSkeleton() {
  return (
    <View
      style={styles.root}
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="scroller-slide-skeleton"
    >
      <View style={styles.author}>
        <View style={[styles.bar, { width: 128, height: 14 }]} />
        <View style={[styles.bar, { width: 88, height: 11 }]} />
        <View style={[styles.bar, { width: 220, maxWidth: "56%", height: 12, marginTop: 4 }]} />
      </View>
      <View style={styles.rail}>
        <View style={[styles.bar, styles.avatar]} />
        {[0, 1, 2, 3].map((i) => <View key={i} style={[styles.bar, styles.dot]} />)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // See-through, so the viewer's own top tabs stay visible above it.
  root: StyleSheet.absoluteFillObject,
  bar: { backgroundColor: BLOCK, borderRadius: 6 },
  author: { position: "absolute", left: 14, bottom: 22, gap: 9, width: "70%" },
  rail: { position: "absolute", right: 10, bottom: 18, alignItems: "center", gap: 22 },
  avatar: { width: 44, height: 44, borderRadius: 12 },
  dot: { width: 40, height: 40, borderRadius: 20 },
});
