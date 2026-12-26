/**
 * Tapping one of your own cards (a post you hold fractions of) on your
 * profile: one sheet with the two
 * things you can do with it, List it for sale or Transfer it to someone, and
 * a way through to the post. Same as the web sheet. Big thumb-sized rows in
 * the same glass sheet as Sell and Send.
 */
import { FractionPostNumber } from "./FractionPostNumber";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "../ui/Icon";
import { FractionSheet } from "./SheetParts";
import { TOTAL_FRACTIONS } from "../../hooks/useFractionMarket";
import { formatCount } from "../../libs/format-count";
import type { TradingCardData } from "../../services/cards.service";

interface Props {
  card: TradingCardData | null;
  onClose: () => void;
  /** Left out where selling is off (store builds). */
  onList?: (p: TradingCardData) => void;
  onTransfer: (p: TradingCardData) => void;
  onOpenPost: (tokenId: string) => void;
  /** This card is off the profile list right now. */
  hidden?: boolean;
  /** Take the card off the profile list (you keep it), or put it back. */
  onToggleHidden?: (p: TradingCardData, hide: boolean) => void;
}

export const ActionRow: React.FC<{ icon: IconName; title: string; hint?: string; onPress: () => void; primary?: boolean; testID?: string }> = ({
  icon,
  title,
  hint,
  onPress,
  primary,
  testID,
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={title}
    accessibilityHint={hint}
    testID={testID}
    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
  >
    <View style={[styles.rowIcon, primary && styles.rowIconPrimary]}>
      <Icon name={icon} size={20} color={primary ? "#000000" : "#FFFFFF"} />
    </View>
    <View style={styles.rowText}>
      <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
      {!!hint && <Text style={styles.rowHint} numberOfLines={1}>{hint}</Text>}
    </View>
    <Icon name="ChevronRight" size={16} color="#71717A" />
  </Pressable>
);

const FractionActionsSheet: React.FC<Props> = ({ card: p, onClose, onList, onTransfer, onOpenPost, hidden = false, onToggleHidden }) => {
  const { t } = useTranslation();
  if (!p) return null;
  const title = p.title?.trim() || t("fractions.postNumber", { id: p.tokenId });
  return (
    <FractionSheet visible={!!p} onClose={onClose} title={title}>
      <FractionPostNumber title={p.title} tokenId={p.tokenId} />
      <View style={styles.head}>
        <View style={styles.thumb}>
          {p.imageUrl ? (
            <Image source={{ uri: p.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
          ) : (
            <Icon name="ChartPie" size={22} color="#A1A1AA" />
          )}
        </View>
        <Text style={styles.owned}>
          {t("fractions.giftYouOwn", { count: p.balance, total: formatCount(TOTAL_FRACTIONS), defaultValue: "You own {{count}} of {{total}}" })}
        </Text>
      </View>
      <View style={styles.actions}>
        {onList && (
          <ActionRow
            primary
            icon="Tag"
            title={t("nftMarket.list", "List it")}
            hint={t("fractions.modeSell", "Sell for tokens")}
            onPress={() => onList(p)}
            testID="fraction-action-list"
          />
        )}
        <ActionRow
          primary={!onList}
          icon="Send"
          title={t("commandCentre.transfer", "Transfer")}
          hint={t("fractions.giftHint", "They go straight from your wallet to theirs.")}
          onPress={() => onTransfer(p)}
          testID="fraction-action-transfer"
        />
        {onToggleHidden && (
          <ActionRow
            icon={hidden ? "Eye" : "EyeOff"}
            title={hidden
              ? t("cards.showOnList", { defaultValue: "Show on my list" })
              : t("cards.removeFromList", { defaultValue: "Remove from list" })}
            hint={hidden
              ? t("cards.showOnListHint", { defaultValue: "Visitors see this card on your profile again." })
              : t("cards.removeFromListHint", { defaultValue: "Hides it from your profile. You still own it." })}
            onPress={() => onToggleHidden(p, !hidden)}
            testID={hidden ? "fraction-action-show" : "fraction-action-remove"}
          />
        )}
        <Pressable
          onPress={() => onOpenPost(p.tokenId)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.viewPost, pressed && { opacity: 0.6 }]}
          testID="fraction-action-post"
        >
          <Icon name="ExternalLink" size={15} color="#A1A1AA" />
          <Text style={styles.viewPostText}>{t("converter.viewPost", "View post")}</Text>
        </Pressable>
      </View>
    </FractionSheet>
  );
};

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: -4 },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  owned: { color: "#A1A1AA", fontSize: 13, flexShrink: 1 },
  actions: { gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  rowPressed: { backgroundColor: "rgba(255,255,255,0.10)", transform: [{ scale: 0.98 }] },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  rowIconPrimary: { backgroundColor: "#FFFFFF" },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  rowHint: { color: "#A1A1AA", fontSize: 12, marginTop: 1 },
  viewPost: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 44, marginTop: 2 },
  viewPostText: { color: "#A1A1AA", fontSize: 14, fontWeight: "500" },
});

export default FractionActionsSheet;
