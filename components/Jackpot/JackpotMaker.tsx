/**
 * Who came up with the jackpot: their own picture, name and badge, read from
 * their account so a new picture or badge shows here too. Opens their profile.
 * Same as web src/components/app/jackpot/JackpotMaker.tsx.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import { useBadgeAccount } from "../../hooks/useAccountBadge";
import { getBadgeUrlFor, storedAvatarSources } from "../../libs/misc";

/** @nickrookie. By wallet: a handle can change hands. */
const MAKER = "0x737a2ef51dada6c163ea4a8a91a59b0c6bf91f47";
const HEIGHT = 32;
/** What the words above it leave free. */
export const MAKER_ROOM = HEIGHT + 12;

export default function JackpotMaker({ bottom, onOpen }: { bottom: number; onOpen: (address: string) => void }) {
  const { t } = useTranslation();
  const account = useBadgeAccount(MAKER);
  if (!account?.username) return null;
  const badge = account.hideBadgeAndBalance ? undefined : getBadgeUrlFor(account);
  const label = t("jackpotPage.by", { name: `@${account.username}`, defaultValue: "by {{name}}" });
  return (
    <View style={[styles.row, { bottom }]} pointerEvents="box-none">
      <Pressable onPress={() => onOpen(MAKER)} hitSlop={6} accessibilityRole="link" accessibilityLabel={label} style={({ pressed }) => [styles.tag, pressed && styles.pressed]}>
        <View pointerEvents="none" style={styles.fill} />
        <View pointerEvents="none" style={styles.inner}>
          <Avatar {...storedAvatarSources(account.avatarImageUrl, MAKER, 24)} size={24} radius={12} name={account.username} />
          <Text style={styles.text} numberOfLines={1}>{label}</Text>
          {badge != null ? <Image source={badge} style={styles.badge} contentFit="contain" /> : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { position: "absolute", left: 12, right: 12, alignItems: "center" },
  tag: { maxWidth: "100%", height: HEIGHT, justifyContent: "center" },
  // On an inner View: theme button material repaints a filled pressable.
  fill: { ...StyleSheet.absoluteFillObject, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.12)" },
  inner: { flexDirection: "row", alignItems: "center", gap: 7, paddingStart: 5, paddingEnd: 10 },
  text: { flexShrink: 1, color: "hsla(0,0%,100%,1)", fontSize: 14, fontWeight: "600" },
  badge: { width: 20, height: 20 },
  pressed: { opacity: 0.85 },
});
