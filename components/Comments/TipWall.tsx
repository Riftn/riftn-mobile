import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { SheetScrollView } from "../ui/DraggableSheet";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";
import { getAvatarUrl } from "../../libs";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useAppTheme } from "../../context/ThemeContext";
import type { Comment } from "../../services/nft.service";
import { personName } from "../../libs/person-name";

const isTokens = (symbol?: string) => !symbol || symbol.toUpperCase() === "DHB";

/** "5,000 tokens" / "12.5 USDC": DHB is the platform's own token, so people read it as tokens. */
export function tipUnitLabel(symbol?: string): string {
  return isTokens(symbol) ? i18n.t("tip.tokensUnit", "tokens") : String(symbol);
}

/** "25K" / "250" / "5 USDC": where space is tight. */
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
  /** This viewer's tip that just landed: the line glows. */
  landedId: number | null;
  onToggle: (id: number) => void;
}

const FACES = 5;
const keyOf = (row: Comment) => String(row.id);

const TipperFace = memo(function TipperFace({ row, size, radius, style }: { row: Comment; size: number; radius: number; style?: ViewStyle }) {
  const { colors } = useAppTheme();
  const avatar = getAvatarUrl((row.user as any)?.avatarImageUrl || "");
  const box = { width: size, height: size, borderRadius: radius };
  return avatar && avatar !== "default-avatar" ? (
    <Image source={{ uri: avatar }} style={[box, style as any]} />
  ) : (
    <View style={[box, styles.initial, style]}>
      <Text style={[styles.initialText, { color: colors.foreground }]}>{personName(row.user).slice(0, 1).toUpperCase()}</Text>
    </View>
  );
});

function Total({ amount, symbol }: { amount: number; symbol?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.total}>
      <GoldCoin size={16} />
      <Text style={[styles.totalText, { color: colors.foreground }]}>{shortAmount(amount, symbol)}</Text>
    </View>
  );
}

const TipRow = memo(function TipRow({ row, index, radius, onPick }: { row: Comment; index: number; radius: number; onPick: (row: Comment) => void }) {
  const { colors } = useAppTheme();
  const name = personName(row.user);
  const said = row.content || (row.gifUrl ? "GIF" : "");
  return (
    <Pressable
      onPress={() => onPick(row)}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${row.tip ? `${fullAmount(Number(row.tip.amount))} ${tipUnitLabel(row.tip.symbol)}` : ""}${said ? `: ${said}` : ""}`}
    >
      <Text style={[styles.rank, { color: colors.foreground }]}>{index + 1}</Text>
      <TipperFace row={row} size={34} radius={radius} />
      <View style={styles.who}>
        <Text numberOfLines={1} style={[styles.name, { color: colors.foreground }]}>{name}</Text>
        {said ? <Text numberOfLines={1} style={[styles.said, { color: colors.foreground }]}>{said}</Text> : null}
      </View>
      {row.tip ? <Total amount={Number(row.tip.amount)} symbol={row.tip.symbol} /> : null}
    </Pressable>
  );
});

/**
 * Tips on a post, as one line above the comments however many people tipped:
 * the faces of the biggest tippers, how many there are, and the total. A tap
 * opens the full list, biggest tip first. A tip sent with a message lifts its
 * comment to the top of the thread; one sent without opens the tipper.
 */
function TipWall({ postTotal, rows, openId, landedId, onToggle }: TipWallProps) {
  const { t } = useTranslation();
  const { colors, isMinimal, themeChoice } = useAppTheme();
  const { showUserProfile } = useUserProfileSheet();
  const { height } = useWindowDimensions();
  const [listOpen, setListOpen] = useState(false);
  const radius = isMinimal ? 0 : themeChoice === "war" || themeChoice === "hacker" ? 4 : 8;

  const glow = useSharedValue(0);
  useEffect(() => {
    if (landedId == null) return;
    glow.value = 1;
    glow.value = withDelay(250, withTiming(0, { duration: 1600 }));
  }, [landedId, glow]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value * 0.14 }));

  const people = useMemo(() => {
    const seen = new Set<string>();
    return rows.filter((row) => {
      const who = String((row as any).address || row.user?.username || row.id).toLowerCase();
      if (seen.has(who)) return false;
      seen.add(who);
      return true;
    });
  }, [rows]);

  const pick = useCallback((row: Comment) => {
    setListOpen(false);
    // A tip sent without a message has no comment to open: the server gives it
    // a negative id (see the tip_wall API).
    const id = Number(row.id);
    if (id >= 0) { if (openId !== id) onToggle(id); return; }
    const address = (row as any).address;
    if (address) showUserProfile(address);
  }, [onToggle, openId, showUserProfile]);

  const messageTotal = rows.reduce((sum, row) => sum + (row.tip && isTokens(row.tip.symbol) ? Number(row.tip.amount) || 0 : 0), 0);
  // The post total includes tips with no message. The wall can be fresher
  // than the post, so use the larger token total without counting tips twice.
  const total = Math.max(Number(postTotal) || 0, messageTotal);
  if (!rows.length && !total) return null;
  const totalView = total > 0 ? <Total amount={total} /> : null;
  // The total is known before the list of who tipped (or it stays private).
  if (!rows.length) {
    return (
      <View style={styles.line}>
        <Text style={[styles.count, { color: colors.foreground }]}>{t("tip.railTitle", "Tips")}</Text>
        {totalView}
      </View>
    );
  }

  const tippers = t("tip.tippers", { count: people.length, shown: formatCompactNumber(people.length) });
  const landed = people.find((row) => Number(row.id) === landedId);
  const faces = (landed ? [landed, ...people.filter((row) => row !== landed)] : people).slice(0, FACES);
  return (
    <>
      <Pressable
        onPress={() => setListOpen(true)}
        style={styles.line}
        accessibilityRole="button"
        accessibilityLabel={total > 0 ? `${tippers}, ${t("tip.railTotal", { amount: total.toLocaleString() })}` : tippers}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: colors.foreground }, glowStyle]} />
        <View style={styles.faces}>
          {faces.map((row, i) => <TipperFace key={keyOf(row)} row={row} size={26} radius={radius} style={i ? styles.overlap : undefined} />)}
        </View>
        <Text numberOfLines={1} style={[styles.count, { color: colors.foreground }]}>{tippers}</Text>
        {totalView}
        <Icon name="ChevronRight" size={16} color="#8B8D90" />
      </Pressable>
      <GlassModal visible={listOpen} onClose={() => setListOpen(false)} presentation="bottom" maxHeight="75%" blurIntensity={40}>
        <View style={styles.sheetHead}>
          <Text style={[styles.sheetTitle, { color: colors.foreground }]}>{tippers}</Text>
          {totalView}
        </View>
        <FlatList
          data={rows}
          keyExtractor={keyOf}
          renderItem={({ item, index }) => <TipRow row={item} index={index} radius={radius} onPick={pick} />}
          renderScrollComponent={(props) => <SheetScrollView {...props} />}
          style={{ flexGrow: 0, maxHeight: height * 0.75 - 110 }}
          contentContainerStyle={{ paddingBottom: 12 }}
        />
      </GlassModal>
    </>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, marginBottom: 4 },
  faces: { flexDirection: "row" },
  overlap: { marginStart: -6 },
  count: { flexShrink: 1, fontSize: 13, fontWeight: "700" },
  total: { flexDirection: "row", alignItems: "center", gap: 5, marginStart: "auto" },
  totalText: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  initial: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(128,128,128,0.35)" },
  initialText: { fontSize: 12, fontWeight: "700" },
  sheetHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  sheetTitle: { fontSize: 16, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, paddingVertical: 7 },
  rank: { minWidth: 18, fontSize: 12, fontWeight: "700", opacity: 0.6, fontVariant: ["tabular-nums"] },
  who: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, fontWeight: "600" },
  said: { fontSize: 12, opacity: 0.7, marginTop: 1 },
  amountChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    opacity: 0.85,
  },
  amountChipText: { fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
});

export default memo(TipWall);
