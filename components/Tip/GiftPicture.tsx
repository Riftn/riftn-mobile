import React, { useState } from "react";
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { KeepDarkScope } from "../../libs/jsx/tone";

/** Each gift cut out whole on nothing. */
const GIFT_PICTURES = "https://riftn.com/gift-show/clear";

type Props = {
  tierKey: string;
  emoji: string;
  /** What it costs, in the coin shown beside it. */
  amount: string;
  coin: ImageSourcePropType;
  size: number;
  /** The pick read back before it is sent: a bigger cost. */
  large?: boolean;
  amountTestID?: string;
};

/** One gift, whole and on a clear background, with what it costs over its foot. */
export default function GiftPicture({ tierKey, emoji, amount, coin, size, large = false, amountTestID }: Props) {
  const [ready, setReady] = useState(false);
  return (
    <View style={[styles.art, { width: size, height: size }]}>
      {/* Shows until the picture arrives, and stays if it never does. */}
      {ready ? null : <Text style={{ fontSize: size * 0.42 }}>{emoji}</Text>}
      <Image
        source={{ uri: `${GIFT_PICTURES}/${tierKey}.webp` }}
        style={StyleSheet.absoluteFill}
        resizeMode="contain"
        onLoad={() => setReady(true)}
      />
      {/* White on its own dark chip in every theme. */}
      <KeepDarkScope>
        <View pointerEvents="none" style={styles.foot}>
          <View style={[styles.cost, large && styles.costLarge]}>
            <Image source={coin} style={large ? styles.coinLarge : styles.coin} resizeMode="contain" />
            <Text testID={amountTestID} style={[styles.amount, large && styles.amountLarge]} numberOfLines={1}>{amount}</Text>
          </View>
        </View>
      </KeepDarkScope>
    </View>
  );
}

const styles = StyleSheet.create({
  art: { alignItems: "center", justifyContent: "center" },
  // Wider than the picture, so a long amount is never cut.
  foot: { position: "absolute", bottom: 0, left: -60, right: -60, alignItems: "center" },
  cost: {
    flexDirection: "row",
    alignItems: "center",
    height: 26,
    gap: 4,
    paddingLeft: 6,
    paddingRight: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(20,20,22,0.92)",
  },
  costLarge: { height: 40, gap: 8, paddingLeft: 10, paddingRight: 12, borderRadius: 10 },
  coin: { width: 18, height: 18 },
  coinLarge: { width: 28, height: 28 },
  amount: { color: "#FFFFFF", fontSize: 14, lineHeight: 18, fontWeight: "700" },
  amountLarge: { fontSize: 22, lineHeight: 28 },
});
