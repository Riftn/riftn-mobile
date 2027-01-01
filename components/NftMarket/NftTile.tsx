import { ppvTokenLabel } from '../../libs/token-label';
/**
 * One NFT in the market grid: square art, its name, and the price when it is
 * listed. Badges sit on the art, so their colours are fixed, not themed.
 */
import React, { memo, useState } from "react";
import { View, Text, Pressable, StyleSheet, type StyleProp, type ImageStyle } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ImageProps } from "expo-image";
import { SmartImage } from "../common/SmartImage";
import { LinearGradient } from "expo-linear-gradient";
import { ethers } from "ethers";
import { ThemeIcon, useTileGlass } from "../page/PageKit";
import { cdnImage } from "../../libs/cdnImage";
import { CHAIN_DOT } from "../../libs/market/chain-dot";
import { KeepDarkScope } from "../../libs/jsx/tone";
import Icon from "../ui/Icon";
import AskTag from "./AskTag";
import NftMotion from "./NftMotion";
import { CHAIN_LABEL } from "../../services/nft-market.service";
import { getNFT } from "../../services/nft.service";
import { useAppTheme } from "../../context/ThemeContext";
import { skeletonFill } from "../../libs/skeleton-fill";
import { fractionImageFor } from "../../libs/fractionThumb";

const PRICE_WHOLE: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };
const PRICE_UNITS: Intl.NumberFormatOptions = { maximumFractionDigits: 3 };
const PRICE_SMALL: Intl.NumberFormatOptions = { maximumSignificantDigits: 3 };

// toLocaleString builds a new number formatter on every call, which is slow on
// Hermes, and every tile in the grid asks for a price on every render. These
// are the same three formatters, built once. `null` when Intl is not there.
let priceFormats: [Intl.NumberFormat, Intl.NumberFormat, Intl.NumberFormat] | null | undefined;
function getPriceFormats() {
  if (priceFormats === undefined) {
    try {
      priceFormats = [
        new Intl.NumberFormat(undefined, PRICE_WHOLE),
        new Intl.NumberFormat(undefined, PRICE_UNITS),
        new Intl.NumberFormat(undefined, PRICE_SMALL),
      ];
    } catch {
      priceFormats = null;
    }
  }
  return priceFormats;
}

export function formatPrice(amount: string, decimals: number): string {
  let n = 0;
  try {
    n = Number(ethers.utils.formatUnits(amount, decimals));
  } catch {
    return "0";
  }
  if (n === 0) return "0";
  const formats = getPriceFormats();
  if (n >= 1000) return formats ? formats[0].format(n) : n.toLocaleString(undefined, PRICE_WHOLE);
  if (n >= 1) return formats ? formats[1].format(n) : n.toLocaleString(undefined, PRICE_UNITS);
  return formats ? formats[2].format(n) : n.toLocaleString(undefined, PRICE_SMALL);
}

/**
 * `width` is the art's on-screen width in points: our own CDN pictures are
 * then fetched at that size instead of the full upload (a 1080x1920 post
 * photo for a 148pt card took ages on a phone connection).
 */
export const NftArt: React.FC<{
  uri: string | null | undefined;
  postTokenId?: string;
  style?: StyleProp<ImageStyle>;
  width?: number;
  onLoad?: ImageProps["onLoad"];
}> = ({ uri, postTokenId, style, width, onLoad }) => {
  const { isLight, isMinimal, skin, accent } = useAppTheme();
  const [failedPrimary, setFailedPrimary] = useState<string>();
  const [failedFallback, setFailedFallback] = useState<string>();
  // Older listings can contain the literal URL generated for an undefined cover.
  const primary = uri?.trim();
  // A missing path joined onto a host ("…/undefined") is a broken picture, never art.
  const needsPost = !primary || primary === failedPrimary || /\/(undefined|null)$/i.test(primary);
  const { data: fallback, isLoading: looking } = useQuery({
    queryKey: ["nft-listing-post-art", postTokenId],
    enabled: !!postTokenId && needsPost,
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async () => {
      const { result: post } = await getNFT(postTokenId!, { allowAnonymous: true });
      return post.isHidden || String(post.tokenId) !== postTokenId ? "" : fractionImageFor(post, 0);
    },
  });
  const usableFallback = fallback !== primary && fallback !== failedFallback ? fallback : undefined;
  const source = needsPost ? usableFallback : primary;
  if (!source) {
    return (
      <View style={[styles.fallback, style]}>
        {/* The icon means "no picture". While one is still being looked up the tile stays plain. */}
        {looking ? null : <ThemeIcon icon="nfts" size={44} style={{ opacity: 0.6 }} />}
      </View>
    );
  }
  return (
    <SmartImage
      key={source}
      source={{ uri: width ? cdnImage(source, { width }) : source }}
      // A quiet block until the picture is here, not a hole in the row.
      style={[{ backgroundColor: skeletonFill({ isLight, isMinimal, skin, accent }) }, style]}
      contentFit="cover"
      cachePolicy="disk"
      recyclingKey={source}
      transition={150}
      onLoad={onLoad}
      onError={() => (needsPost ? setFailedFallback : setFailedPrimary)(source)}
    />
  );
};

interface Props {
  name: string;
  collection?: string | null;
  image: string | null;
  postTokenId?: string;
  chainId: number;
  price?: { amount: string; decimals: number; symbol: string } | null;
  priceLabel?: string;
  badge?: string | null;
  /** Asking price on the art, when the tile marks one of yours as for sale. */
  ask?: { amount: string; decimals: number; symbol: string } | null;
  /** Art only with the price on the image: the 3-across grid inside a collection. */
  compact?: boolean;
  /** On-screen width of the tile in points, for the CDN size. */
  artWidth?: number;
  /** In the cart (bulk buy): undefined outside cart mode. */
  selected?: boolean;
  /** Cannot join the cart (other chain or coin, or your own). */
  dimmed?: boolean;
  /** A ⋮ button in the bottom corner, under the art. */
  onMore?: () => void;
  onPress: () => void;
}

const NftTile: React.FC<Props> = ({ name, collection, image, postTokenId, chainId, price, priceLabel, badge, ask, compact, artWidth, selected, dimmed, onMore, onPress }) => {
  const { t } = useTranslation();
  const { pane, frost } = useTileGlass();
  // A finger resting on the card plays it again.
  const [again, setAgain] = useState(0);
  // A minted post without words goes by its number.
  const label = name.trim() || (postTokenId ? `#${postTokenId}` : "");
  return (
  <Pressable
    onPress={onPress}
    onLongPress={postTokenId ? () => setAgain((n) => n + 1) : undefined}
    delayLongPress={1500}
    style={({ pressed }) => [styles.tile, pane, selected && styles.tileSelected, dimmed && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}
    accessibilityRole="button"
    accessibilityLabel={label || undefined}
    accessibilityState={selected === undefined ? undefined : { selected }}
  >
    {frost}
    {/* Badges and the name strip sit on the art, so System Light leaves them dark. */}
    <KeepDarkScope>
    <View style={styles.artWrap}>
      <NftArt uri={image} postTokenId={postTokenId} style={styles.art} width={artWidth} />
      {postTokenId ? <NftMotion key={postTokenId} postTokenId={postTokenId} again={again} /> : null}
      {compact ? (
        <View style={[styles.dot, { backgroundColor: CHAIN_DOT[chainId] ?? "#FFFFFF" }]} accessibilityLabel={CHAIN_LABEL[chainId] ?? String(chainId)} />
      ) : null}
      {ask ? (
        <View style={[styles.ask, !!badge && styles.askBadge]}>
          <AskTag amount={formatPrice(ask.amount, ask.decimals)} currency={ask.symbol} />
        </View>
      ) : null}
      {selected !== undefined ? (
        <View style={[styles.check, selected ? styles.checkOn : styles.checkOff]}>
          {selected ? <Icon name="Check" size={12} color="#09090B" strokeWidth={3.5} /> : null}
        </View>
      ) : badge ? <Text style={[styles.badge, styles.badgeRight, compact && styles.badgeSmall]}>{badge}</Text> : null}
      {compact ? (
        <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.82)"]} style={[styles.overlay, onMore && styles.overlayMore]} pointerEvents="none">
          {label ? <Text numberOfLines={1} style={styles.overlayName}>{label}</Text> : null}
          {price ? (
            <Text numberOfLines={1} style={styles.overlayPrice}>{`${formatPrice(price.amount, price.decimals)} ${ppvTokenLabel(price.symbol)}`}</Text>
          ) : priceLabel ? (
            <Text numberOfLines={1} style={styles.overlayLabel}>{priceLabel}</Text>
          ) : null}
        </LinearGradient>
      ) : null}
    </View>
    </KeepDarkScope>
    {compact ? null : <View style={[styles.meta, onMore && styles.metaMore]}>
      <Text numberOfLines={1} style={styles.collection}>{[collection, CHAIN_LABEL[chainId]].filter(Boolean).join(" · ")}</Text>
      <Text numberOfLines={1} style={styles.name}>{label || "\u00A0"}</Text>
      {price ? (
        <Text numberOfLines={1} style={styles.price}>
          {priceLabel ? <Text style={styles.priceLabel}>{priceLabel} </Text> : null}
          {formatPrice(price.amount, price.decimals)} <Text style={styles.symbol}>{ppvTokenLabel(price.symbol)}</Text>
        </Text>
      ) : null}
    </View>}
    {onMore ? (
      <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel={t("fractions.ownMore", { name, defaultValue: "More options for {{name}}" })} style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]}>
        {compact ? <KeepDarkScope><Icon name="MoreVertical" size={16} color="#FFFFFF" /></KeepDarkScope> : <Icon name="MoreVertical" size={16} color="#D4D4D8" />}
      </Pressable>
    ) : null}
  </Pressable>
  );
};

const styles = StyleSheet.create({
  tile: { flex: 1, borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  tileSelected: { borderWidth: 2, borderColor: "#FFFFFF" },
  check: { position: "absolute", top: 6, right: 6, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: "#FFFFFF" },
  checkOff: { backgroundColor: "rgba(0,0,0,0.55)", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.85)" },
  artWrap: { width: "100%", aspectRatio: 1 },
  art: { width: "100%", height: "100%" },
  fallback: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.05)" },
  badge: {
    position: "absolute",
    top: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  badgeRight: { right: 8 },
  ask: { position: "absolute", top: 8, left: 8, right: 8, flexDirection: "row" },
  askBadge: { right: 44 },
  badgeSmall: { top: 6, right: 6, fontSize: 9 },
  dot: { position: "absolute", left: 7, top: 7, width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: "rgba(0,0,0,0.4)" },
  overlay: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingTop: 22, paddingBottom: 6, gap: 1 },
  overlayMore: { paddingEnd: 34 },
  overlayName: { color: "#FFFFFF", fontSize: 11.5, fontWeight: "700" },
  overlayPrice: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  overlayLabel: { color: "rgba(255,255,255,0.7)", fontSize: 10.5 },
  meta: { padding: 10, gap: 2 },
  metaMore: { paddingRight: 34 },
  more: { position: "absolute", right: 0, bottom: 0, width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  collection: { color: "#808089", fontSize: 11 },
  name: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "600" },
  price: { color: "#FFFFFF", fontSize: 13, marginTop: 2 },
  priceLabel: { color: "#808089", fontSize: 11 },
  symbol: { color: "#A1A1AA" },
});

export default memo(NftTile);
