import React, { memo } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import { giftPicture } from "../../libs/post-gifts";
import type { TipTierKey } from "../../config/gift-tiers";

// Small, and each one tucked a little under the last.
const ROW = { flexDirection: "row", alignItems: "center", marginStart: 2 } as const;
const GIFT = { width: 18, height: 18 } as const;
const NEXT = { width: 18, height: 18, marginStart: -6 } as const;

/** The biggest gifts a post was given, after its tip count, for everyone who sees it. */
export const TipTopGifts = memo(function TipTopGifts({ gifts }: { gifts: TipTierKey[] }) {
  return (
    <View testID="tip-top-gifts" accessible={false} importantForAccessibility="no-hide-descendants" style={ROW}>
      {gifts.map((key, i) => (
        <Image key={key} testID={`tip-top-gift-${key}`} source={{ uri: giftPicture(key) }} style={i ? NEXT : GIFT} contentFit="contain" accessible={false} />
      ))}
    </View>
  );
});
