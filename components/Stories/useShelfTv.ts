import { useCallback, useMemo } from "react";
import { Linking } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { useKidsModeLock } from "../../hooks/useKidsModeLock";
import { apiClient } from "../../libs/api.client";
import { shelfTv, type ShelfTv } from "../../libs/shelf-tv";
import { tvSound } from "../../libs/tv-sound";
import { getCachedMuted } from "../../libs/videoMutedState";
import { storiesState } from "../../store/stories.store";
import { ScreenNames } from "../../navigation/ScreenNames";

/** The channel most people are watching, with its number kept up to date. */
export function useTopTv(enabled: boolean): ShelfTv | null {
  const { data } = useQuery({
    queryKey: ["shelf-tv"],
    enabled,
    retry: false,
    staleTime: 15_000,
    queryFn: () => apiClient.get<ShelfTv>("/tv/top", { quiet: true }),
    refetchInterval: 30_000,
  });
  // The channel is always on air, so nothing waits for the number.
  return useMemo(() => enabled ? shelfTv(data) : null, [enabled, data]);
}

/** Live TV's tile in the activity bar. */
export function useShelfTv(enabled: boolean) {
  const kids = useKidsModeLock();
  const navigation = useNavigation<any>();
  const tv = useTopTv(enabled && !kids);
  const id = tv?.id;
  // The App Store build has no TV page, so there it opens the channel's own site.
  const openTv = useCallback(() => {
    // From the preview, the page opens with the sound the preview had.
    if (storiesState.viewer) tvSound.off = getCachedMuted();
    if (DIGITAL_PURCHASES_ENABLED) navigation.navigate(ScreenNames.TV, { c: id });
    else void Linking.openURL("https://botflix.tv").catch(() => {});
  }, [navigation, id]);
  return { tv, openTv };
}
