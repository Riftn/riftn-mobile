import React, { type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "../../context/AuthContext";
import { useAppTheme } from "../../context/ThemeContext";
import { usePremium } from "../../hooks/usePremium";
import { useBadgeTierLabel } from "../../i18n/badge-tier-label";
import { tierForBadgeImage } from "../../libs/badgeShowcase";
import { getBadgeUrl, getProfileBadgeStyle, resolveBadgeBalance, resolveBadgeLock, resolveBadgeUsername } from "../../libs/misc";
import { wearBlueTick } from "../../services/premium.service";
import BadgeArtwork from "../common/BadgeArtwork";
import CustomSwitch from "../ui/CustomSwitch";
import { PremiumTick } from "./PremiumMark";

const ART = 26;

/** The animal badge or the blue tick by your name. Without an animal badge, a switch for the tick alone. */
export function NameBadgePicker({ style }: { style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const user = useUser() as any;
  const client = useQueryClient();
  const { me, change } = usePremium();
  const tierLabel = useBadgeTierLabel();
  if (!me?.tick) return null;

  const { worn, canPick } = me.tick;
  const image = getBadgeUrl(resolveBadgeBalance(user), { lock: resolveBadgeLock(user), username: resolveBadgeUsername(user) }) as number | undefined;
  const tier = image ? tierForBadgeImage(image) : null;
  const address = String(user?.walletAddress || user?.address || "").toLowerCase();
  const wash = (alpha: number) => (isLight ? `hsla(240,8%,5%,${alpha})` : `hsla(0,0%,100%,${alpha})`);
  const pick = (on: boolean) => {
    if (on === worn || change.isPending) return;
    change.mutate(() => wearBlueTick(on), { onSuccess: () => client.setQueryData(["premium-status", address], on) });
  };
  if (!canPick) {
    return (
      <View testID="name-badge-picker" style={[s.switchRow, style]}>
        <PremiumTick size={24} />
        <Text className="text-white" numberOfLines={1} style={s.label}>{t("premium.markLabel")}</Text>
        <CustomSwitch value={worn} onValueChange={pick} busy={change.isPending} accessibilityLabel={t("premium.markLabel")} />
      </View>
    );
  }
  const option = (on: boolean, art: ReactNode, label: string) => (
    <Pressable
      testID={on ? "name-badge-tick" : "name-badge-animal"}
      accessibilityRole="radio"
      accessibilityState={{ checked: worn === on, disabled: change.isPending }}
      accessibilityLabel={label}
      disabled={change.isPending}
      onPress={() => pick(on)}
      style={s.option}
    >
      <View style={[s.fill, { borderColor: wash(worn === on ? 0.6 : 0.1), backgroundColor: wash(worn === on ? 0.1 : 0.04) }]}>
        <View style={s.art}>{art}</View>
        <Text className="text-white" numberOfLines={2} style={s.label}>{label}</Text>
      </View>
    </Pressable>
  );

  return (
    <View testID="name-badge-picker" style={style}>
      <Text className="text-white" style={s.title}>{t("premiumPlan.nameBadge")}</Text>
      <View accessibilityRole="radiogroup" style={s.row}>
        {option(false, image ? <BadgeArtwork source={image} contentFit="contain" style={getProfileBadgeStyle(image, ART, ART)} /> : null, tier ? tierLabel(tier) : t("badgeOrder.nft"))}
        {option(true, <PremiumTick size={24} />, t("premium.markLabel"))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 14, fontWeight: "600", marginBottom: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  row: { flexDirection: "row", gap: 8 },
  option: { flex: 1, minWidth: 0 },
  fill: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1 },
  art: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  label: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 18, fontWeight: "600" },
});
