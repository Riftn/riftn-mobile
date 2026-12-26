import React from "react";
import { ScrollView, Text, View } from "react-native";
import { formatCount } from "../../libs/format-count";
import { useTranslation } from "react-i18next";
import type { getStreamRewards } from "../../services/live-rewards.service";
import { PointsIcon } from "./PointsIcon";
import { useRewardNames } from "./useRewardNames";

// hsla, not hex: the System Light tone pass leaves translucent white alone.
const CHIP = {
  flexDirection: "row" as const, alignItems: "center" as const, gap: 4, maxWidth: "100%" as const,
  borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: "hsla(0, 0%, 100%, 0.15)",
};

// Memoised: the player above re-renders on every chat line, and this strip only
// changes when the rewards query hands it new data.
export const StreamChatRewards = React.memo(function StreamChatRewards({ summary }: { summary: Awaited<ReturnType<typeof getStreamRewards>> }) {
  const { t } = useTranslation();
  const recent = summary.recentRedemptions ?? [];
  const nameOf = useRewardNames([...summary.rewards, ...recent]);
  if (!summary.rewards.length && !recent.length) return null;
  return (
    <View testID="stream-chat-rewards" className="mx-3 my-1 gap-1 rounded-lg bg-black/55 px-2 py-1">
      {summary.rewards.length > 0 && (
        <View className="flex-row items-start gap-2">
          <Text className="text-xs font-semibold text-white" style={{ paddingVertical: 2 }}>{t("livePoints.rewards")}</Text>
          {/* Each offer is its own chip and the row wraps, so an offer is
              never cut in half at the screen edge. Three rows show (whole chips), more scroll. */}
          <ScrollView style={{ flex: 1, maxHeight: 68 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {summary.rewards.map(r => (
                <View key={r.id} style={CHIP}>
                  <Text className="text-xs text-white" numberOfLines={1} style={{ flexShrink: 1 }}>{nameOf(r.title)}</Text>
                  <PointsIcon size={12} color="white" />
                  <Text className="text-xs text-white">{formatCount(r.cost)}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}
      {recent.length > 0 && (
        <View className="flex-row items-start gap-2">
          <Text className="text-xs font-semibold text-white" style={{ paddingVertical: 2 }}>{t("livePoints.studio.queue")}</Text>
          <ScrollView style={{ flex: 1, maxHeight: 68 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {recent.map(r => (
                <View key={r.id} style={CHIP}>
                  <Text className="text-xs text-white" numberOfLines={1} style={{ flexShrink: 1 }}>{nameOf(r.title)}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
});
