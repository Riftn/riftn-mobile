import React from "react";
import { ScrollView, Text, View } from "react-native";
import { formatCount } from "../../libs/format-count";
import { useTranslation } from "react-i18next";
import type { getStreamRewards } from "../../services/live-rewards.service";
import { PointsIcon } from "./PointsIcon";
import { useRewardNames } from "./useRewardNames";

// hsla, not hex: the System Light tone pass leaves these alone.
const CHIP = {
  flexDirection: "row" as const, alignItems: "center" as const, gap: 4, maxWidth: 224, height: 24,
  borderRadius: 8, borderWidth: 1, borderColor: "hsla(0, 0%, 100%, 0.1)", paddingHorizontal: 8, backgroundColor: "hsla(0, 0%, 0%, 0.55)",
};

// Memoised: the player above re-renders on every chat line, and this strip only
// changes when the rewards query hands it new data.
export const StreamChatRewards = React.memo(function StreamChatRewards({ summary }: { summary: Awaited<ReturnType<typeof getStreamRewards>> }) {
  const { t } = useTranslation();
  const recent = summary.recentRedemptions ?? [];
  const nameOf = useRewardNames([...summary.rewards, ...recent]);
  if (!summary.rewards.length && !recent.length) return null;
  // One slim bar that scrolls sideways: the offers, then what was just redeemed.
  return (
    <ScrollView testID="stream-chat-rewards" horizontal showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, marginBottom: 8 }}
      contentContainerStyle={{ alignItems: "center", gap: 6, paddingHorizontal: 16 }}>
      {summary.rewards.map(r => (
        <View key={r.id} style={CHIP}>
          <Text className="text-xs text-white" numberOfLines={1} style={{ flexShrink: 1 }}>{nameOf(r.title)}</Text>
          <PointsIcon size={12} color="white" />
          <Text className="text-xs font-semibold text-white">{formatCount(r.cost)}</Text>
        </View>
      ))}
      {recent.length > 0 && (
        <View style={CHIP}>
          <Text className="text-xs font-semibold text-white">{t("livePoints.studio.queue")}</Text>
        </View>
      )}
      {recent.map(r => (
        <View key={r.id} style={CHIP}>
          <Text className="text-xs text-white" numberOfLines={1} style={{ flexShrink: 1 }}>{nameOf(r.title)}</Text>
        </View>
      ))}
    </ScrollView>
  );
});
