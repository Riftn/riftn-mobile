import { ppvTokenLabel } from '../../libs/token-label';
/**
 * The market's opening shot: one NFT at full width, cycling through the newest
 * few. Listings lead; minted posts fill in when nothing is for sale yet.
 * Colours are fixed (KeepDarkScope): everything sits on the art.
 *
 * No blurred copy of the art behind it: on phones the art fills the whole card,
 * so the blur was never seen, and on Android it was a second full-size decode
 * plus a software blur on every slide.
 */
import React, { useContext, useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, AccessibilityInfo, useWindowDimensions } from "react-native";
import { NavigationContext } from "@react-navigation/native";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { NftArt, formatPrice } from "./NftTile";
import { CHAIN_LABEL } from "../../services/nft-market.service";

export interface SpotlightItem {
  key: string;
  name: string;
  image: string | null;
  postTokenId?: string;
  chainId: number;
  price?: { amount: string; decimals: number; symbol: string } | null;
  onOpen: () => void;
}

const NftSpotlight: React.FC<{ items: SpotlightItem[] }> = ({ items }) => {
  const { t } = useTranslation();
  const [at, setAt] = useState(0);
  const { width } = useWindowDimensions();
  const count = items.length;

  // The slides only turn while this screen is the one in front: behind a
  // pushed screen each turn was a re-render and a full-width picture to load
  // for nobody. Read from the context so it also renders outside a navigator.
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused?.() ?? true);
  useEffect(() => {
    if (!navigation) return;
    setFocused(navigation.isFocused());
    const on = navigation.addListener("focus", () => setFocused(true));
    const off = navigation.addListener("blur", () => setFocused(false));
    return () => { on(); off(); };
  }, [navigation]);

  useEffect(() => {
    if (count < 2 || !focused) return;
    let id: ReturnType<typeof setInterval> | null = null;
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!live || reduce) return;
      id = setInterval(() => setAt((i) => (i + 1) % count), 6000);
    });
    return () => {
      live = false;
      if (id) clearInterval(id);
    };
  }, [count, at, focused]);

  if (!count) return null;
  const item = items[Math.min(at, count - 1)];

  return (
    <KeepDarkScope>
    <View style={styles.wrap}>
      <Pressable onPress={item.onOpen} accessibilityRole="button" accessibilityLabel={item.name}>
        <NftArt uri={item.image} postTokenId={item.postTokenId} style={styles.art} width={width - 32} />
        <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.88)"]} style={styles.shade} pointerEvents="none" />
      </Pressable>
      <View style={styles.copy} pointerEvents="box-none">
        <Text style={styles.kicker}>
          {item.price ? t("nftMarket.spotlightForSale", { defaultValue: "For sale now" }) : t("nftMarket.spotlightNew", { defaultValue: "Just minted" })}
          {" · "}
          {CHAIN_LABEL[item.chainId] ?? item.chainId}
        </Text>
        <Text numberOfLines={2} style={styles.title}>{item.name}</Text>
        <View style={styles.row}>
          <Pressable onPress={item.onOpen} style={({ pressed }) => [styles.cta, pressed && { transform: [{ scale: 0.96 }] }]} accessibilityRole="button">
            <Text style={styles.ctaText}>
              {item.price
                ? t("nftMarket.buyFor", { defaultValue: "Buy for {{price}}", price: `${formatPrice(item.price.amount, item.price.decimals)} ${ppvTokenLabel(item.price.symbol)}` })
                : t("nftMarket.makeOffer", { defaultValue: "Make an offer" })}
            </Text>
          </Pressable>
          {count > 1 ? (
            <View style={styles.dots}>
              {items.map((it, i) => (
                <Pressable key={it.key} onPress={() => setAt(i)} hitSlop={6} accessibilityRole="button" accessibilityLabel={it.name}>
                  <View style={[styles.dot, i === at && styles.dotOn]} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </View>
    </KeepDarkScope>
  );
};

const styles = StyleSheet.create({
  wrap: { borderRadius: 18, overflow: "hidden", backgroundColor: "#09090B", marginTop: 4 },
  art: { width: "100%", aspectRatio: 4 / 3 },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "70%" },
  copy: { position: "absolute", left: 0, right: 0, bottom: 0, padding: 16, gap: 8 },
  kicker: {
    alignSelf: "flex-start",
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    // Dark, not frosted white: a white tint vanished over bright photos.
    backgroundColor: "rgba(0,0,0,0.62)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.22)",
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  title: { color: "#FFFFFF", fontSize: 22, lineHeight: 26, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.55)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  cta: { backgroundColor: "#FFFFFF", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  ctaText: { color: "#000000", fontSize: 13.5, fontWeight: "800" },
  dots: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.4)" },
  dotOn: { width: 18, backgroundColor: "#FFFFFF" },
});

export default NftSpotlight;
