import React, { useState } from "react";
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import Svg, { Path } from "react-native-svg";

/** Each gift cut out whole on nothing. Bump the number when a picture there changes, so no phone keeps the old one. */
const GIFT_PICTURES = "https://riftn.com/gift-show/clear";
const GIFT_PICTURES_V = 6;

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

/** One gift, whole and on a clear background, with what it costs under it. */
export default function GiftPicture({ tierKey, emoji, amount, coin, size, large = false, amountTestID }: Props) {
  const [ready, setReady] = useState(false);
  return (
    <View style={styles.gift}>
      <View style={[styles.art, { width: size, height: size }]}>
        {/* Shows until the picture arrives, and stays if it never does. As big
            as the picture, so the swap doesn't make the gift grow. */}
        {ready ? null : <Text style={{ fontSize: size * 0.7, lineHeight: size }} allowFontScaling={false}>{emoji}</Text>}
        <Image
          source={{ uri: tierKey === "applesauce" ? `${GIFT_PICTURES}/applesauce.png?v=2` : `${GIFT_PICTURES}/${tierKey}.webp?v=${GIFT_PICTURES_V}` }}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
          onLoad={() => setReady(true)}
        />
        {ready && tierKey === "ultimate" && (
          <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={size} height={size} viewBox="0 0 360 360">
            <Path d="M143 93L157 66L171 93Z" fill="#ffae41" />
            <Path d="M157 66L163 68L176 92L170 93Z" fill="#bf630e" />
          </Svg>
        )}
      </View>
      <View style={[styles.cost, large && styles.costLarge]}>
        <Image source={coin} style={large ? styles.coinLarge : styles.coin} resizeMode="contain" />
        <Text testID={amountTestID} style={[styles.amount, large && styles.amountLarge]} numberOfLines={1}>{amount}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gift: { alignItems: "center" },
  art: { alignItems: "center", justifyContent: "center" },
  cost: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  costLarge: { gap: 8, marginTop: 8 },
  coin: { width: 16, height: 16 },
  coinLarge: { width: 24, height: 24 },
  amount: { color: "#F9FBFF", fontSize: 14, lineHeight: 20, fontWeight: "700" },
  amountLarge: { fontSize: 22, lineHeight: 28 },
});
