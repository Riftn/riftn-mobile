import React, { memo, useCallback, useEffect, useRef } from "react";
import { Image, Pressable, ScrollView, Text, View, StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";
import { getAvatarUrl } from "../../libs";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE } from "../../theme/minimal";
import type { Comment } from "../../services/nft.service";
import { personName } from "../../libs/person-name";

const isTokens = (symbol?: string) => !symbol || symbol.toUpperCase() === "DHB";

/** "5,000 tokens" / "12.5 USDC": DHB is the platform's own token, so people read it as tokens. */
export function tipUnitLabel(symbol?: string): string {
  return isTokens(symbol) ? i18n.t("tip.tokensUnit", "tokens") : String(symbol);
}

/** "25K" / "250" / "5 USDC": the rail's tag, where space is tight. */
function shortAmount(amount: number, symbol?: string): string {
  const num = amount >= 1000 ? formatCompactNumber(amount) : amount.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return isTokens(symbol) ? num : `${num} ${symbol}`;
}

function fullAmount(amount: number): string {
  return amount.toLocaleString(undefined, { maximumFractionDigits: 20 });
}

/** The gold coin: Riftn's mark struck into a gold disc. */
export const GoldCoin = memo(function GoldCoin({ size = 14 }: { size?: number }) {
  return <Image source={require("../../assets/web-icons/dehub-coin.png")} style={{ width: size, height: size }} resizeMode="contain" />;
});

/** The amount next to a tipped comment's name: the coin and the figure, no box
 * (the gold box read as a loud yellow button). */
export function TipAmountChip({ amount, symbol }: { amount: number; symbol?: string; minimal?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.amountChip}>
      <GoldCoin size={12} />
      <Text style={[styles.amountChipText, { color: colors.foreground }]}>
        {fullAmount(amount)} {tipUnitLabel(symbol)}
      </Text>
    </View>
  );
}

interface TipWallProps {
  postTotal?: number;
  rows: Comment[];
  openId: number | null;
  /** A tip message that just posted: its chip drops in and glows. */
  landedId: number | null;
  onToggle: (id: number) => void;
}

/**
 * The coin rail: everyone who tipped, biggest first, as one slim row of chips
 * above the thread. Tapping a chip sent with a message lifts its comment to
 * the top of the list; a tip without a message shows the tipper's name.
 */
function TipWall({ postTotal, rows, openId, landedId, onToggle }: TipWallProps) {
  const { t } = useTranslation();
  const { colors, isMinimal, themeChoice } = useAppTheme();
  const radius = isMinimal ? 0 : themeChoice === "war" || themeChoice === "hacker" ? 4 : 12;
  const messageTotal = rows.reduce((sum, row) => sum + (row.tip && isTokens(row.tip.symbol) ? Number(row.tip.amount) || 0 : 0), 0);
  // The post total includes tips with no message. The wall can be fresher
  // than the post, so use the larger token total without counting tips twice.
  const total = Math.max(Number(postTotal) || 0, messageTotal);
  if (!rows.length && !total) return null;
  return (
    <View accessibilityLabel={rows.length ? t("tip.wallLabel") : t("tip.railTitle", "Tips")} style={styles.wrap}>
      <View style={styles.head}>
        <GoldCoin size={16} />
        <Text style={[styles.headTitle, { color: colors.foreground }]}>{t("tip.railTitle", "Tips")}</Text>
        {total > 0 ? (
          <Text style={[styles.headTotal, { color: colors.foreground }]}>
            {t("tip.railTotal", "{{amount}} tokens", { amount: total.toLocaleString() })}
          </Text>
        ) : null}
      </View>
      {rows.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {rows.map((row, index) => (
          <TipPill
            key={row.id}
            row={row}
            index={index}
            radius={radius}
            open={openId === Number(row.id)}
            landed={landedId === Number(row.id)}
            onToggle={onToggle}
          />
        ))}
      </ScrollView>}
    </View>
  );
}

const PAD = 4;

const TipPill = memo(function TipPill({
  row, index, radius, open, landed, onToggle,
}: { row: Comment; index: number; radius: number; open: boolean; landed: boolean; onToggle: (id: number) => void }) {
  const { colors, isMinimal } = useAppTheme();
  // Built here so a tap re-renders the two chips that change, not the rail.
  const rowId = Number(row.id);
  // A tip sent without a message has no comment to open: the server gives it
  // a negative id (see the tip_wall API).
  const silent = rowId < 0;
  const onPress = useCallback(() => { if (!silent) onToggle(rowId); }, [onToggle, rowId, silent]);
  const top = index === 0;
  const inner = Math.max(0, radius - PAD);
  const glow = useSharedValue(landed ? 1 : 0);
  const drop = useSharedValue(landed ? 0 : 1);
  const wasLanded = useRef(false);
  useEffect(() => {
    if (!landed || wasLanded.current) return;
    wasLanded.current = true;
    drop.value = 0;
    glow.value = 1;
    drop.value = withSpring(1, { damping: 14, stiffness: 170 });
    glow.value = withDelay(250, withTiming(0, { duration: 1600 }));
  }, [landed, drop, glow]);
  const anim = useAnimatedStyle(() => ({
    opacity: Math.min(1, drop.value * 1.5),
    transform: [{ translateY: (1 - drop.value) * -16 }, { scale: 0.9 + drop.value * 0.1 }],
    shadowOpacity: glow.value * 0.55,
    borderColor: open
      ? "rgba(255,255,255,0.65)"
      : top
        ? "rgba(255,255,255,0.30)"
        : glow.value > 0
          ? `rgba(255,255,255,${(0.14 + glow.value * 0.5).toFixed(3)})`
          : (isMinimal ? MINIMAL_HAIRLINE : "rgba(255,255,255,0.13)"),
  }));
  const name = personName(row.user);
  const avatar = getAvatarUrl((row.user as any)?.avatarImageUrl || "");
  const hasAvatar = !!avatar && avatar !== "default-avatar";
  return (
    <Animated.View
      style={[
        styles.pill,
        { borderRadius: radius },
        isMinimal && { backgroundColor: "#000" },
        open && { backgroundColor: "rgba(255,255,255,0.12)" },
        anim,
      ]}
    >
      <Pressable
        onPress={onPress}
        style={styles.pillInner}
        disabled={silent}
        accessibilityRole={silent ? "text" : "button"}
        accessibilityState={silent ? undefined : { expanded: open }}
        accessibilityLabel={`${name}, ${row.tip ? `${fullAmount(Number(row.tip.amount))} ${tipUnitLabel(row.tip.symbol)}` : ""}: ${row.content || ""}`}
      >
        {hasAvatar ? (
          <Image source={{ uri: avatar }} style={[styles.avatar, { borderRadius: inner }]} />
        ) : (
          <View style={[styles.avatar, { borderRadius: inner, backgroundColor: "rgba(255,255,255,0.14)" }]}>
            <Text style={[styles.avatarText, { color: colors.foreground }]}>{name.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        {row.tip ? (
          <View style={styles.tag}>
            <GoldCoin size={15} />
            <Text style={[styles.tagText, { color: colors.foreground }]}>
              {shortAmount(Number(row.tip.amount), row.tip.symbol)}
            </Text>
          </View>
        ) : null}
        <Text numberOfLines={1} style={[styles.text, { color: colors.foreground }]}>
          {row.content || (row.gifUrl ? "GIF" : name)}
        </Text>
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  wrap: { marginBottom: 6, gap: 8, paddingTop: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  headTitle: { fontSize: 12, fontWeight: "700" },
  headTotal: { marginLeft: "auto", fontSize: 12, fontWeight: "700", opacity: 0.7, fontVariant: ["tabular-nums"] },
  strip: { paddingVertical: 2, gap: 6 },
  pill: {
    maxWidth: 240,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.13)",
    backgroundColor: "rgba(255,255,255,0.07)",
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  pillInner: { flexDirection: "row", alignItems: "center", gap: 7, padding: PAD, paddingRight: 10 },
  avatar: { width: 26, height: 26, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarText: { fontSize: 11, fontWeight: "700" },
  tag: { height: 26, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 5, paddingRight: 7 },
  tagText: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  text: { flexShrink: 1, fontSize: 13, opacity: 0.88 },
  amountChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    opacity: 0.85,
  },
  amountChipText: { fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
});

export default memo(TipWall);
