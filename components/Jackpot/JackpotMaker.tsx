/**
 * Who came up with the jackpot: their name and badge, read from
 * their account so a new name or badge shows here too. Opens their profile.
 * Same as web src/components/app/jackpot/JackpotMaker.tsx.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { CardTag, TAG_HEIGHT, WORDS_OVER_FOOT, WORD_GAP } from "../Stories/CardWords";
import { useBadgeAccount } from "../../hooks/useAccountBadge";
import { getBadgeUrlFor } from "../../libs/misc";

/** @nickrookie. By wallet: a handle can change hands. */
const MAKER = "0x737a2ef51dada6c163ea4a8a91a59b0c6bf91f47";
/** The prize and the line under it keep these heights, so the row above them is always in one place. */
export const PRIZE_HEIGHT = 68;
export const LINE_HEIGHT = 24;
const ABOVE_FOOT = WORDS_OVER_FOOT + LINE_HEIGHT + WORD_GAP + PRIZE_HEIGHT + WORD_GAP;

/** Beside the word tag. Drawn over the page's tap areas, so it opens their profile and not the jackpot. */
export default function JackpotMaker({ bottom, onOpen }: { bottom: number; onOpen: (address: string) => void }) {
  const { t } = useTranslation();
  const account = useBadgeAccount(MAKER);
  const badge = !account || account.hideBadgeAndBalance ? undefined : getBadgeUrlFor(account);
  const label = t("jackpotPage.by", { name: `@${account?.username}`, defaultValue: "by {{name}}" });
  return (
    <View style={[styles.row, { bottom: bottom + ABOVE_FOOT }]} pointerEvents="box-none">
      <CardTag kind="jackpot" />
      {account?.username ? (
        <Pressable onPress={() => onOpen(MAKER)} hitSlop={11} accessibilityRole="link" accessibilityLabel={label} style={({ pressed }) => [styles.maker, pressed && styles.pressed]}>
          <Text style={styles.text} numberOfLines={1}>{label}</Text>
          {badge != null ? <Image source={badge} style={styles.badge} contentFit="contain" /> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { position: "absolute", left: 16, right: 16, height: TAG_HEIGHT, flexDirection: "row", alignItems: "center", gap: 8 },
  maker: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  text: { flexShrink: 1, color: "hsla(0,0%,100%,1)", fontSize: 14, fontWeight: "600" },
  badge: { width: 20, height: 20 },
  pressed: { opacity: 0.85 },
});
