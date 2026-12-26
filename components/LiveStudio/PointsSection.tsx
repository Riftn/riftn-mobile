/**
 * Live Studio's loyal viewers on a phone: the creator's top viewers by points,
 * a point for every minute watched and one per 100 DHB paid.
 */
import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import PersonAvatar from "../common/PersonAvatar";
import { getAvatarUrl } from "../../libs/misc";
import { getPointsBoard } from "../../services/live.service";

import { formatCount } from '../../libs/format-count';
import { personName } from "../../libs/person-name";
import PageContentSkeleton from "../common/PageContentSkeleton";
import LoadErrorState from "../ui/LoadErrorState";

// Memoised: the studio screen re-renders on every drag frame and key typed in
// its overlay editor, and this section's props do not change with those.
export const PointsSection = React.memo(function PointsSection({ address }: { address: string | null | undefined }) {
  const { t } = useTranslation();
  const { data, isLoading, isLoadingError, refetch } = useQuery({
    queryKey: ["points-board", address, 10],
    queryFn: () => getPointsBoard(address || "", 10),
    enabled: !!address,
    staleTime: 60_000,
  });
  return (
    <View className="gap-3">
      <Text className="text-theme-neutrals-500 text-xs">{t("liveStudio.points.intro")}</Text>
      {isLoading ? (
        <PageContentSkeleton section style={{ paddingHorizontal: 0 }} />
      ) : isLoadingError ? (
        <LoadErrorState compact onRetry={refetch} />
      ) : !data?.length ? (
        <Text className="text-theme-neutrals-500 text-sm">{t("liveStudio.points.empty")}</Text>
      ) : (
        data.map((r, i) => (
          <View key={r.address} className="flex-row items-center gap-3">
            <Text className="text-theme-neutrals-500 text-sm w-5 text-center">{i + 1}</Text>
            <PersonAvatar person={r} uri={getAvatarUrl(r.avatarImageUrl, 28)} size={28} name={r.displayName || r.username} />
            <Text className="text-white text-sm flex-1" numberOfLines={1}>
              {personName(r)}
            </Text>
            <Text className="text-theme-neutrals-300 text-sm">{t("liveOverlay.points", { count: r.points, formatted: formatCount(r.points) })}</Text>
          </View>
        ))
      )}
    </View>
  );
});
