import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import { MenuViewport } from "../Chat/MenuViewport";
import React, { useCallback } from "react";
import { View, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { useProfilePins } from "../../hooks/usePinnedPosts";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import VisibleFeedCard, { useVisibleFeedCards } from "../Feed/VisibleFeedCard";
import { useCinematicPhone } from "../../hooks/useCinematicPhone";
import ProfileEmptyState from "./ProfileEmptyState";
import { ProfilePostsLoading, ProfileTabError } from "./ProfileTabNote";
import { PaneAnimatedFlatList } from "./profilePaneScroll";
import { profileHeaderBleed } from "./profileHeaderBleed";

interface PinnedRouteProps {
  address?: string;
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  listHeader?: React.ReactElement | null;
  onBeforeNavigate?: () => void;
}

const NO_ITEMS: UnifiedFeedItem[] = [];

const PinnedRoute: React.FC<PinnedRouteProps> = ({ address, listRef, onScroll, listHeader, onBeforeNavigate }) => {
  const { t } = useTranslation();
  const cinematicPhone = useCinematicPhone();
  const cinematic = cinematicPhone && !!listHeader;
  // The same query the pin row patches, so a pin or unpin shows here at once.
  const pinsQuery = useProfilePins(address);
  const items: UnifiedFeedItem[] = pinsQuery.data || [];
  const loading = !!address && pinsQuery.isLoading;
  const error = pinsQuery.error ? ((pinsQuery.error as any)?.message || t("common.failedToLoad")) : null;
  const load = useCallback(() => { pinsQuery.refetch(); }, [pinsQuery]);

  const keyExtractor = useCallback(
    (item: UnifiedFeedItem, idx: number) => `${item.tokenId ?? idx}`,
    [],
  );
  const { visibilityStore, viewabilityConfig, onViewableItemsChanged } = useVisibleFeedCards(keyExtractor);

  const emptyComponent = loading ? (
    <ProfilePostsLoading cinematic={cinematic} inset={cinematic ? 8 : 0} />
  ) : error ? (
    <ProfileTabError gutter={cinematic ? 0 : 16} message={error} onRetry={load} />
  ) : (
    <ProfileEmptyState gutter={cinematic ? 0 : 16} kind="pinned" title={t("profile.noPinnedPosts")} />
  );

  return (
    <MenuViewport>
    <PaneAnimatedFlatList
      ref={listRef}
      data={error ? NO_ITEMS : items}
      keyExtractor={keyExtractor}
      renderItem={({ item, index }) => (
        <View style={cinematic ? { paddingHorizontal: 8 } : undefined}>
          <VisibleFeedCard
            cinematic={cinematic}
            item={item}
            store={visibilityStore}
            rowKey={keyExtractor(item, index)}
            onBeforeNavigate={onBeforeNavigate}
          />
        </View>
      )}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={emptyComponent}
      ListHeaderComponentStyle={profileHeaderBleed(cinematic ? 0 : 16, cinematic ? 0 : 8)}
      contentContainerStyle={{ paddingHorizontal: cinematic ? 0 : 16, paddingTop: cinematic ? 0 : 8, paddingBottom: TAB_BAR_PAGE_END }}
      windowSize={7}
      maxToRenderPerBatch={4}
      initialNumToRender={4}
      onScroll={onScroll}
      scrollEventThrottle={16}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
      showsVerticalScrollIndicator={false}
    />
    </MenuViewport>
  );
};

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins); that should not rebuild this tab and its list.
export default React.memo(PinnedRoute);
