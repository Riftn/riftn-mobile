import React, { useCallback, useMemo, useState } from "react";
import { PixelRatio, StyleSheet, Text, View, type LayoutChangeEvent, type NativeSyntheticEvent, type StyleProp, type TextLayoutEventData, type TextStyle } from "react-native";
import { measureText, nameSteps, needsMeasure, snugName } from "../../libs/snugName";

/** Measured once per name while the app is open. */
const measured = new Map<string, number[]>();

/** A name on one line with its badge right behind it, also when the name is cut with "…". */
export default function SnugName({ name, style, children }: { name: string; style: StyleProp<TextStyle>; children?: React.ReactNode }) {
  const [row, setRow] = useState(0);
  const [badge, setBadge] = useState(0);
  const [, redraw] = useState(0);
  const key = `${PixelRatio.getFontScale()}:${name}`;
  const long = needsMeasure(name);
  const steps = useMemo(() => (long ? nameSteps(name) : []), [name, long]);
  const widths = measured.get(key);
  // Without a badge there is nothing to line up.
  const cut = widths && badge > 0 ? snugName(name, steps, widths, row - badge) : name;
  const onRow = useCallback((event: LayoutChangeEvent) => setRow(event.nativeEvent.layout.width), []);
  const onBadge = useCallback((event: LayoutChangeEvent) => setBadge(event.nativeEvent.layout.width), []);
  const onLines = (event: NativeSyntheticEvent<TextLayoutEventData>) => {
    if (measured.size > 300) measured.clear();
    measured.set(key, event.nativeEvent.lines.map(line => line.width));
    redraw(count => count + 1);
  };
  return (
    <View style={styles.row} onLayout={onRow}>
      <Text style={[style, styles.name]} numberOfLines={1}>{cut}</Text>
      <View style={styles.badge} onLayout={onBadge}>{children}</View>
      {long && badge > 0 && !widths ? (
        <View style={styles.ruler} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text key={key} style={[style, styles.lines]} onTextLayout={onLines}>{measureText(steps)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  name: { flexShrink: 1 },
  badge: { flexShrink: 0, flexDirection: "row", alignItems: "center" },
  ruler: { position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "hidden", opacity: 0 },
  lines: { position: "absolute", left: 0, top: 0, width: 900 },
});
