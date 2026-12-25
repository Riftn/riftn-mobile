import React from "react";
import { View, Text, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import SkeletonBlock from "../Feed/SkeletonBlock";
import FeedCardSkeleton from "../Feed/FeedCardSkeleton";
import { LATE_ROW_HOLD_MS, RouteBusyContext, useRouteBusy } from "../../context/RouteBusyContext";

/**
 * What a profile tab shows under the profile's top while it has no rows.
 *
 * These go in the list's own ListEmptyComponent. A separate list for loading,
 * for an error and for the rows each drew the whole top of the profile again,
 * so its photo and cover went blank every time a tab finished loading.
 *
 * The page's opening placeholder waits only a moment for these: on a slow
 * connection the person comes first and their posts fill in under them.
 */

/** Empty tiles in the shape of a tab's grid. */
export function ProfileTilesLoading({ columns, count, ratio, gap, radius, inset = 0 }: {
  columns: number;
  count: number;
  /** Width over height of one tile. */
  ratio: number;
  gap: number;
  radius: number;
  inset?: number;
}) {
  useRouteBusy(true, LATE_ROW_HOLD_MS);
  const rows = Array.from({ length: Math.ceil(count / columns) }, (_, row) => row);
  return (
    <View style={{ gap, paddingHorizontal: inset }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {rows.map((row) => (
        <View key={row} style={{ flexDirection: "row", gap }}>
          {Array.from({ length: columns }, (_, column) => (
            <SkeletonBlock key={column} style={{ flex: 1, aspectRatio: ratio, borderRadius: radius }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** Empty posts, spaced like the cards that replace them. */
export function ProfilePostsLoading({ cinematic, inset = 0 }: { cinematic: boolean; inset?: number }) {
  useRouteBusy(true, LATE_ROW_HOLD_MS);
  return (
    <RouteBusyContext.Provider value={null}>
      <View style={inset ? { paddingHorizontal: inset } : undefined}>
        {cinematic ? <FeedCardSkeleton count={3} cinematic edgeInset={inset} /> : <FeedCardSkeleton count={3} />}
      </View>
    </RouteBusyContext.Provider>
  );
}

/** Two empty plan cards. */
export function PlansLoading() {
  useRouteBusy(true, LATE_ROW_HOLD_MS);
  return (
    <View style={{ gap: 12 }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SkeletonBlock style={{ height: 132, borderRadius: 12 }} />
      <SkeletonBlock style={{ height: 132, borderRadius: 12 }} />
    </View>
  );
}

export function ProfileTabError({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, paddingHorizontal: 24, gap: 12 }}>
      <Icon name="WifiOff" size={48} color="#808089" />
      <Text style={{ color: "#A6A9AC", fontSize: 14, textAlign: "center" }}>{message || t("common.failedToLoad")}</Text>
      <Pressable
        onPress={onRetry}
        hitSlop={8}
        accessibilityRole="button"
        style={{ height: 40, borderWidth: 1, borderColor: "rgba(255,255,255,0.30)", borderRadius: 12, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" }}
      >
        <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "500" }}>{t("common.retry")}</Text>
      </Pressable>
    </View>
  );
}
