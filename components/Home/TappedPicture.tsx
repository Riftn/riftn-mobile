import React from "react";
import { View } from "react-native";
import SmartImage from "../common/SmartImage";
import { tileInBox, type OpenFrom } from "../../libs/videoOpening";

/**
 * The picture of the tile a clip was opened from, in the clip's box.
 *
 * The phone keeps a decoded picture under the size it was drawn at. The full
 * size poster is another size, so it was decoded from its file again, and a
 * tapped video opened on a black page until that was done. This draws the
 * tile's picture at the tile's own size, which is there at once, and blows it
 * up to where the poster will be.
 */
export default function TappedPicture({ from, width, onShown }: {
  from: OpenFrom;
  /** Width of the box the clip fills. */
  width: number;
  onShown?: () => void;
}) {
  const { left, top, scale } = tileInBox(from, width);
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left, top, width: from.width, height: from.height, transformOrigin: [0, 0, 0], transform: [{ scale }] }}
    >
      <SmartImage source={from.picture} autoplay={false} contentFit="cover" transition={0} style={{ width: from.width, height: from.height }} onDisplay={onShown} />
    </View>
  );
}
