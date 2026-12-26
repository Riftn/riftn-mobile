import React, { useMemo } from "react";
import { View } from "react-native";
import SmartImage from "./SmartImage";
import { photoAsDrawn } from "../../libs/photos-on-hand";

/**
 * A photo opened from a card, as that card is drawing it: there in the first
 * frame, and blown up to where the whole photo will sit in this box. Nothing
 * for a photo no card has drawn.
 */
export default function PhotoAsDrawn({ uri, width, height, onShown }: { uri: string; width: number; height: number; onShown?: () => void }) {
  const copy = useMemo(() => photoAsDrawn(uri), [uri]);
  if (!copy) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute", left: (width - copy.width) / 2, top: (height - copy.height) / 2, width: copy.width, height: copy.height,
        transform: [{ scale: Math.min(width / copy.width, height / copy.height) }],
      }}
    >
      <SmartImage source={{ uri: copy.uri }} autoplay={false} contentFit="contain" transition={0} onDisplay={onShown} style={{ width: "100%", height: "100%" }} />
    </View>
  );
}
