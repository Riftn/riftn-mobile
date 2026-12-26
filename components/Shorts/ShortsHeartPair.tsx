import React from "react";
import { View } from "react-native";
import { HeartIcon } from "../ui/HeartIcon";

const hearts = [
  { size: 84, x: -32, y: 10, direction: 1 },
  { size: 64, x: 38, y: -16, direction: -1 },
] as const;

/** Both hearts share the viewer's existing animation and lifetime. */
export function ShortsHeartPair({ tilt }: { tilt: number }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {hearts.map(({ size, x, y, direction }) => (
        <View
          key={direction}
          style={{
            position: "absolute",
            left: x - size / 2,
            top: y - size / 2,
            transform: [{ rotate: `${direction * tilt}deg` }],
          }}
        >
          <HeartIcon liked size={size} color="#FF2D55" />
        </View>
      ))}
    </View>
  );
}
