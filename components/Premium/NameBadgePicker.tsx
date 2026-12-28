import React, { type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "../../context/AuthContext";
import { useAppTheme } from "../../context/ThemeContext";
import { usePremium } from "../../hooks/usePremium";
import { useBadgeTierLabel } from "../../i18n/badge-tier-label";
import { tierForBadgeImage } from "../../libs/badgeShowcase";
import type { PremiumLook } from "../../libs/premiumTick";
import { getBadgeUrl, getProfileBadgeStyle, resolveBadgeBalance, resolveBadgeLock, resolveBadgeUsername } from "../../libs/misc";
import { wearPremiumMark } from "../../services/premium.service";
import BadgeArtwork from "../common/BadgeArtwork";
import Icon from "../ui/Icon";
import { PremiumArt } from "./PremiumMark";

const ART = 26;

/** One mark by your name: the animal badge (or nothing, without one), the blue tick or the crown. */
export function NameBadgePicker({ style }: { style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const user = useUser() as any;
  const client = useQueryClient();
  const { me, change } = usePremium();
  const tierLabel = useBadgeTierLabel();
  if (!me?.tick) return null;

  const { worn, canPick, crown } = me.tick;
  const now: PremiumLook | null = !worn ? null : crown ? "crown" : "tick";
  const image = getBadgeUrl(resolveBadgeBalance(user), { lock: resolveBadgeLock(user), username: resolveBadgeUsername(user) }) as number | undefined;
  const tier = image ? tierForBadgeImage(image) : null;
  const address = String(user?.walletAddress || user?.address || "").toLowerCase();
  const wash = (alpha: number) => (isLight ? `hsla(240,8%,5%,${alpha})` : `hsla(0,0%,100%,${alpha})`);
  const pick = (look: PremiumLook | null) => {
    if (look === now || change.isPending) return;
    change.mutate(() => wearPremiumMark(look), { onSuccess: () => client.setQueryData(["premium-status", address], look) });
  };
  const option = (look: PremiumLook | null, art: ReactNode, label: string) => (
    <Pressable
      testID={`name-badge-${look ?? "animal"}`}
      accessibilityRole="radio"
      accessibilityState={{ checked: now === look, disabled: change.isPending }}
      accessibilityLabel={label}
      disabled={change.isPending}
      onPress={() => pick(look)}
      style={s.option}
    >
      <View style={[s.fill, { borderColor: wash(now === look ? 0.6 : 0.1), backgroundColor: wash(now === look ? 0.1 : 0.04) }]}>
        <View style={s.art}>{art}</View>
        <Text className="text-white" numberOfLines={2} style={s.label}>{label}</Text>
      </View>
    </Pressable>
  );

  return (
    <View testID="name-badge-picker" style={style}>
      <Text className="text-white" style={s.title}>{t("premiumPlan.nameBadge")}</Text>
      <View accessibilityRole="radiogroup" style={s.row}>
        {canPick
          ? option(null, image ? <BadgeArtwork source={image} contentFit="contain" style={getProfileBadgeStyle(image, ART, ART)} /> : null, tier ? tierLabel(tier) : t("badgeOrder.nft"))
          : option(null, <Icon name="Ban" size={24} color="#FFFFFF" />, t("premiumPlan.noMark"))}
        {option("tick", <PremiumArt look="tick" size={24} />, t("premium.markLabel"))}
        {option("crown", <PremiumArt look="crown" size={24} />, t("premium.crownLabel"))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 14, fontWeight: "600", marginBottom: 8 },
  row: { flexDirection: "row", gap: 8 },
  option: { flex: 1, minWidth: 0 },
  fill: { flex: 1, alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1 },
  art: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  label: { width: "100%", textAlign: "center", fontSize: 14, lineHeight: 18, fontWeight: "600" },
});
