import React from "react";
import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useAppTheme } from "../../context/ThemeContext";

/** Each coin's own colour (hue, saturation, lightness), washed over the page. Anything else is grey. */
const TINTS: Record<string, string> = {
  DHB: "38, 53%, 51%",
  ETH: "228, 76%, 65%",
  BNB: "44, 75%, 50%",
  BTC: "33, 93%, 54%",
  SOL: "259, 89%, 66%",
  USDC: "211, 68%, 47%",
  USDT: "161, 62%, 39%",
};

/** One coin in the wallet: what it is, how much, and what that is worth. */
export default function CoinCard({ symbol, icon, name, amount, worth, onPress, accessibilityLabel }: {
  symbol: string;
  icon?: ImageSourcePropType;
  name: string;
  amount: React.ReactNode;
  worth?: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const { colors } = useAppTheme();
  const tint = TINTS[symbol] ?? "223, 6%, 53%";
  return (
    <View style={s.cell}>
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}>
        <View style={[s.card, { borderColor: `hsla(${tint}, 0.28)` }]}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, opacity: 0.55 }]} />
          <LinearGradient colors={[`hsla(${tint}, 0.3)`, `hsla(${tint}, 0.1)`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={s.head}>
            {icon ? <Image source={icon} style={s.icon} /> : <View style={[s.icon, s.unknown]}><Text style={s.short}>{symbol.slice(0, 2)}</Text></View>}
            <Text numberOfLines={1} style={s.name}>{name}</Text>
          </View>
          <View>
            {typeof amount === "string" ? <Text numberOfLines={1} adjustsFontSizeToFit style={s.amount}>{amount}</Text> : amount}
            <Text numberOfLines={1} style={s.worth}>{worth || " "}</Text>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  cell: { flexBasis: "47%", flexGrow: 1, maxWidth: "50%" },
  card: { minHeight: 116, borderRadius: 12, borderWidth: 1, overflow: "hidden", padding: 12, justifyContent: "space-between", gap: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  icon: { width: 28, height: 28, borderRadius: 14 },
  unknown: { alignItems: "center", justifyContent: "center", backgroundColor: "hsla(0, 0%, 50%, 0.25)" },
  short: { color: "#fff", fontSize: 10, fontWeight: "700" },
  name: { flex: 1, color: "#fff", fontSize: 14, fontWeight: "500", textTransform: "capitalize" },
  amount: { color: "#fff", fontSize: 18, lineHeight: 24, fontWeight: "600", fontVariant: ["tabular-nums"] },
  worth: { color: "#C4C4CC", fontSize: 12, lineHeight: 17, fontVariant: ["tabular-nums"] },
});
