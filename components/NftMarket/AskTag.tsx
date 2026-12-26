import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { afterCoin } from "../../libs/token-label";

const COIN = require("../../assets/web-icons/dehub-coin.png");

/**
 * The asking price, on the picture of something you own that is for sale.
 * hsla: it sits on the art, so System Light must not flip it.
 */
export default function AskTag({ amount, currency }: { amount: string; currency: string }) {
  const { t } = useTranslation();
  const unit = afterCoin(currency);
  return (
    <View style={styles.tag} accessible accessibilityLabel={`${t("fractions.forSaleTab", { defaultValue: "For sale" })}, ${amount}${unit}`} testID="ask-tag">
      <Icon name="Tag" size={12} color="hsla(0, 0%, 100%, 1)" />
      <Text style={styles.text} numberOfLines={1}>{`${amount}${unit}`}</Text>
      {unit ? null : <Image source={COIN} style={styles.coin} />}
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minWidth: 0, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6, backgroundColor: "hsla(0, 0%, 0%, 0.72)" },
  text: { color: "hsla(0, 0%, 100%, 1)", fontSize: 11, lineHeight: 13, fontWeight: "700", flexShrink: 1, fontVariant: ["tabular-nums"] },
  coin: { width: 12, height: 12 },
});
