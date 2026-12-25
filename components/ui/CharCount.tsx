import React from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";

/** Letters used, shown only once the limit is close. Holds its space so nothing moves. */
export function CharCount({ length, max, className, style }: { length: number; max: number; className?: string; style?: StyleProp<TextStyle> }) {
  const near = length >= max * 0.8;
  return (
    <Text
      className={className}
      style={near ? style : [style, { opacity: 0 }]}
      accessibilityElementsHidden={!near}
      importantForAccessibility={near ? "auto" : "no-hide-descendants"}
    >
      {`${length}/${max}`}
    </Text>
  );
}
