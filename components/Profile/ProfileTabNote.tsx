import React from "react";
import { View } from "react-native";
import SkeletonBlock from "../Feed/SkeletonBlock";
import FeedCardSkeleton from "../Feed/FeedCardSkeleton";
import { LATE_ROW_HOLD_MS, RouteBusyContext, useRouteBusy } from "../../context/RouteBusyContext";
import LoadErrorState from "../ui/LoadErrorState";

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
            <SkeletonBlock key={column} area style={{ flex: 1, aspectRatio: ratio, borderRadius: radius }} />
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

/** `gutter` is the side padding of the list it stands in. */
export function ProfileTabError({ message, onRetry, gutter }: { message?: string | null; onRetry: () => void; gutter?: number }) {
  return <LoadErrorState message={message || undefined} onRetry={onRetry} gutter={gutter} />;
}
