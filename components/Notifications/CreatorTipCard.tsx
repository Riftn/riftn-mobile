import React, { useState } from "react";
import { dropZeroCounts } from "../../libs/drop-zero-counts";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import LateArrival from "../common/LateArrival";
import { useAppTheme } from "../../context/ThemeContext";
import { useOpenPage } from "../page/openPage";
import { getUnifiedFeed } from "../../services/feed.unified.service";
import { TIP_GROUP, TIP_HEAD, TIP_TRY, pickCreatorTip, tipDue, type CreatorTip, type TipPost, type TipSide } from "../../libs/creator-tip";
import { useCreatorTipPrefs } from "../../libs/creator-tip-prefs";
import { formatCount } from "../../libs/format-count";

/** One tip a week from the creator's own numbers, above their notifications (Requests 43928dc6). */
export default function CreatorTipCard({ wallet }: { wallet: string }) {
  const { prefs, close, setPace } = useCreatorTipPrefs(wallet);
  const due = !!prefs && tipDue(prefs.pace, prefs.closedWeek, Date.now());
  const { data: tip } = useQuery({
    queryKey: ["creator-tip", wallet.toLowerCase()],
    enabled: due,
    staleTime: 6 * 60 * 60_000,
    queryFn: async () => {
      const res = await getUnifiedFeed({ minter: wallet.toLowerCase(), sortBy: "createdAt", sortOrder: "desc", page: 1, limit: 50 });
      return pickCreatorTip((res?.result ?? []) as TipPost[], Date.now());
    },
  });
  const [late] = useState(!tip);
  if (!due || !tip) return null;
  return (
    <LateArrival late={late}>
      <CreatorTipView tip={tip} onClose={close} onPace={(pace) => { setPace(pace); close(); }} />
    </LateArrival>
  );
}

function Chip({ label, onPress, expanded }: { label: string; onPress: () => void; expanded?: boolean }) {
  const openPage = useOpenPage();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={expanded === undefined ? undefined : { expanded }} hitSlop={4}>
      {({ pressed }) => (
        <View className={openPage ? "" : "border border-white/15 bg-white/[0.06]"}
          style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: openPage ? 0 : 12, borderRadius: 10, opacity: pressed ? 0.85 : 1 }}>
          <Text className="text-white" style={{ fontSize: 13, fontWeight: "500" }}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function CreatorTipView({ tip, onClose, onPace }: { tip: CreatorTip; onClose: () => void; onPace: (pace: "month" | "off") => void }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const openPage = useOpenPage();
  const [open, setOpen] = useState<"why" | "fewer" | null>(null);
  const side = (row: TipSide, best: boolean) => {
    const ink = best ? "text-white" : "text-theme-neutrals-400";
    const weight = best ? "500" : "400";
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text numberOfLines={1} className={`flex-1 ${ink}`} style={{ fontSize: 13, fontWeight: weight }}>{t(`creatorTip.group.${row.group}`, { defaultValue: TIP_GROUP[row.group] })}</Text>
        <Text className={ink} style={{ fontSize: 13, fontWeight: weight }}>
          {dropZeroCounts(t("creatorTip.side", { defaultValue: "{{views}} views · {{posts}} posts", views: formatCount(row.views), posts: formatCount(row.posts) }))}
        </Text>
      </View>
    );
  };
  return (
    // The open page has no boxes: words straight on it, a hairline before the list.
    <View className={openPage ? "border-b border-white/10" : "border border-white/10 bg-white/[0.03]"}
      style={openPage ? { padding: 16, marginBottom: 8 } : { borderRadius: 12, padding: 12, marginHorizontal: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flexShrink: 0, marginTop: 1 }}><Icon name="Lightbulb" size={20} color="#FFFFFF" /></View>
        <View className="flex-1 min-w-0">
          <Text accessibilityRole="header" className="text-white" style={{ fontSize: 14, fontWeight: "600" }}>{t("creatorTip.title", "Your tip this week")}</Text>
          <Text className="text-white" style={{ fontSize: 14, lineHeight: 20, marginTop: 4 }}>
            {t(`creatorTip.head.${tip.kind}`, { defaultValue: TIP_HEAD[tip.kind], times: tip.times })}{" "}
            <Text className="text-theme-neutrals-400">{t(`creatorTip.try.${tip.kind}`, { defaultValue: TIP_TRY[tip.kind] })}</Text>
          </Text>
        </View>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.close", "Close")}
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", marginTop: -6, marginRight: -6 }}>
          <Icon name="X" size={16} color={colors.neutrals[400]} />
        </Pressable>
      </View>
      {open === "why" ? (
        <View style={{ marginTop: 12, paddingStart: 32, gap: 8 }}>
          {side(tip.better, true)}
          {side(tip.other, false)}
          <Text className="text-theme-neutrals-400" style={{ fontSize: 12, lineHeight: 16 }}>
            {t("creatorTip.how", "Typical views per post, from your latest posts.")}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: openPage ? 20 : 8, marginTop: openPage ? 4 : 12, paddingStart: 32 }}>
        {open === "fewer" ? (
          <>
            <Chip label={t("creatorTip.monthly", "Once a month")} onPress={() => onPace("month")} />
            <Chip label={t("creatorTip.off", "Turn off tips")} onPress={() => onPace("off")} />
          </>
        ) : (
          <>
            <Chip label={t("creatorTip.why", "See why")} expanded={open === "why"} onPress={() => setOpen(open === "why" ? null : "why")} />
            <Chip label={t("creatorTip.fewer", "Fewer tips")} onPress={() => setOpen("fewer")} />
          </>
        )}
      </View>
    </View>
  );
}
