/**
 * A .eth name inside a line of text: bold with a soft tint, tap opens its card
 * (EnsCardHost). Plain nested Text so it wraps with the words around it on
 * both iOS and Android.
 */
import React from "react";
import { Text } from "react-native";
import { openEnsCard } from "../../libs/ens-card-events";

export function EnsNameText({ name, onLongPress }: { name: string; onLongPress?: () => void }) {
  return (
    <Text
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={() => openEnsCard(name)}
      onLongPress={onLongPress}
      suppressHighlighting
      testID="ens-name"
      style={{ fontWeight: "700", backgroundColor: "rgba(127,127,127,0.18)" }}
    >
      {` ${name} `}
    </Text>
  );
}
