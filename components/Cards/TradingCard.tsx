/**
 * One fraction holding drawn as a collectible card: the post's picture full
 * bleed, its rarity and how many you hold on top, the title and creator at the
 * bottom. Rarity comes from how many of the post's fractions are out in the
 * world; the rarer the card, the stronger its edge in the theme's accent.
 * Twin of riftn-web src/components/app/cards-game/TradingCard.tsx.
 */
import React, { memo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useAppTheme } from "../../context/ThemeContext";
import Icon from "../ui/Icon";
import { CoAuthorFace } from "../common/CoAuthorBits";
import { fractionImageFor, firstFeedImage } from "../../libs/fractionThumb";
import { formatCount } from "../../libs/format-count";
import type { CardPerson, CardRarity } from "../../services/cards.service";
import { personHandle as nameHandle, personName as nameOf } from "../../libs/person-name";

const PIPS: Record<CardRarity, number> = { common: 1, rare: 2, epic: 3, legendary: 4 };
/** How strong the accent edge is, by rarity. */
const EDGE: Record<CardRarity, number> = { common: 0, rare: 0.45, epic: 0.75, legendary: 1 };

export function rarityLabel(t: TFunction, rarity: CardRarity | null): string {
  if (!rarity) return t("cards.rarityNew", { defaultValue: "Not out yet" });
  return t(`cards.rarity.${rarity}`, {
    defaultValue: { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary" }[rarity],
  });
}

export function personName(p: CardPerson | null | undefined): string {
  if (!p) return "";
  return nameHandle(p, nameOf(p));
}

export const faceOf = (p: CardPerson) => ({
  address: p.address,
  username: p.username ?? undefined,
  displayName: p.displayName ?? undefined,
  avatarImageUrl: p.avatarImageUrl ?? undefined,
});

interface Props {
  tokenId: string;
  title: string | null;
  imageUrl: string | null;
  imageUrls?: string[];
  postType: string | null;
  creator: CardPerson | null;
  rarity: CardRarity | null;
  out?: number;
  /** How many you hold; hidden when undefined. */
  count?: number;
  /** A card you are missing from a set: drawn faded. */
  missing?: boolean;
  selected?: boolean;
  /** Small cards (the trade picker) drop the creator row. */
  compact?: boolean;
}

const TradingCard: React.FC<Props> = ({ tokenId, title, imageUrl, imageUrls, postType, creator, rarity, out, count, missing, selected, compact }) => {
  const { t } = useTranslation();
  const { accent } = useAppTheme();
  const [failed, setFailed] = useState(false);
  const cover = fractionImageFor({ tokenId, imageUrl, imageUrls }, 400) || imageUrl || firstFeedImage(tokenId, postType, 400);
  const src = !failed && cover ? cover : null;
  const name = (title || "").trim() || t("fractions.postNumber", { id: tokenId });
  const edge = rarity ? EDGE[rarity] : 0;
  const [r, g, b] = accent;
  const border = selected
    ? `rgba(${r}, ${g}, ${b}, 1)`
    : edge > 0
      ? `rgba(${r}, ${g}, ${b}, ${0.35 + edge * 0.6})`
      : "rgba(255,255,255,0.12)";

  return (
    <View
      className="dark-surface"
      testID="trading-card"
      style={[
        styles.card,
        { borderColor: border, borderWidth: selected ? 2.5 : edge >= 0.75 ? 2 : 1 },
        missing && styles.missing,
      ]}
    >
      {src ? (
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setFailed(true)} />
      ) : (
        // Text and audio posts: a quiet glyph, the title reads at the bottom.
        <View style={styles.textCard}>
          <Icon name={/audio/.test(postType || "") ? "Music" : "AlignLeft"} size={compact ? 18 : 26} color="rgba(255,255,255,0.28)" />
        </View>
      )}
      <View style={styles.top}>
        {missing ? <View /> : (
        <View style={[styles.chip, styles.rarityChip]}>
          {rarity && (
            <View style={styles.pips}>
              {Array.from({ length: 4 }, (_, i) => (
                <View key={i} style={[styles.pip, { backgroundColor: i < PIPS[rarity] ? "rgba(255,255,255,1)" : "rgba(255,255,255,0.3)" }]} />
              ))}
            </View>
          )}
          {/* Small cards keep the pips only; the word does not fit. */}
          {compact && rarity ? null : <Text style={styles.chipText} numberOfLines={1}>{rarityLabel(t, rarity)}</Text>}
        </View>
        )}
        {count !== undefined && (
          <View style={styles.chip}>
            <Text style={styles.chipText}>×{formatCount(count)}</Text>
          </View>
        )}
      </View>
      <LinearGradient
        colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)", "rgba(0,0,0,0.85)"]}
        locations={[0, 0.45, 1]}
        style={[styles.bottom, compact && styles.bottomCompact]}
      >
        <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={2}>{name}</Text>
        {!compact && (
          <View style={styles.byline}>
            {creator && <CoAuthorFace user={faceOf(creator)} size={16} />}
            <Text style={styles.creator} numberOfLines={1}>{personName(creator)}</Text>
            {out !== undefined && out > 0 && (
              <Text style={styles.out}>{t("cards.outCount", { count: out, value: formatCount(out), defaultValue: "{{value}} out" })}</Text>
            )}
          </View>
        )}
      </LinearGradient>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { width: "100%", aspectRatio: 5 / 7, borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(0,0,0,1)" },
  missing: { opacity: 0.4 },
  textCard: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingBottom: 40, backgroundColor: "rgba(39,39,42,1)" },
  top: { position: "absolute", top: 6, left: 6, right: 6, flexDirection: "row", justifyContent: "space-between", gap: 4 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.6)" },
  rarityChip: { flexShrink: 1, minWidth: 0 },
  pips: { flexDirection: "row", gap: 2 },
  pip: { width: 4, height: 4, borderRadius: 2 },
  chipText: { color: "rgba(255,255,255,1)", fontSize: 10, fontWeight: "700", flexShrink: 1 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 10, paddingBottom: 10, paddingTop: 32 },
  bottomCompact: { paddingHorizontal: 6, paddingBottom: 6, paddingTop: 20 },
  title: { color: "rgba(255,255,255,1)", fontSize: 13, lineHeight: 16, fontWeight: "700" },
  titleCompact: { fontSize: 11, lineHeight: 13 },
  byline: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  creator: { flex: 1, minWidth: 0, color: "rgba(255,255,255,0.85)", fontSize: 11 },
  out: { color: "rgba(255,255,255,0.78)", fontSize: 11 },
});

export default memo(TradingCard);
