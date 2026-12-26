import React, { type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

/**
 * A detail opened over its list, on the same page. The list stays where it is
 * underneath: Back finds the same place and the same pictures, not the top of
 * a list that loads again.
 */
export default function StepOver({ over, children }: { over?: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.fill}>
      <View
        // A view that is only sometimes see-through moves its children to another parent.
        collapsable={false}
        style={[styles.fill, !!over && styles.under]}
        pointerEvents={over ? "none" : "auto"}
        accessibilityElementsHidden={!!over}
        importantForAccessibility={over ? "no-hide-descendants" : "auto"}
      >
        {children}
      </View>
      {over ? <View style={StyleSheet.absoluteFill}>{over}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  under: { opacity: 0 },
});
