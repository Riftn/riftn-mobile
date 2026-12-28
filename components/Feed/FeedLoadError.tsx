import React from "react";
import { View } from "react-native";
import LoadErrorState from "../ui/LoadErrorState";

/** A feed that could not load and has nothing saved to show. */
export default function FeedLoadError({ art, onRetry, fill = true }: { art: string; onRetry: () => unknown; fill?: boolean }) {
  return (
    <View accessibilityLiveRegion="polite" style={{ flex: fill ? 1 : undefined, justifyContent: "center" }}>
      <LoadErrorState art={art} onRetry={onRetry} />
    </View>
  );
}
