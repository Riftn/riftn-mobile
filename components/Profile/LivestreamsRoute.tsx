import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import React from "react";
import type { NativeSyntheticEvent, NativeScrollEvent } from "react-native";
import CompactVideoInfiniteList from "../Home/CompactVideoInfiniteList";
import { useCinematicPhone } from "../../hooks/useCinematicPhone";

const FALLBACK_ADDRESS = "0x4B12Ca78C722253cd174Db212E2122b1E635a18A";

interface LivestreamsRouteProps {
  address?: string;
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  showCreator?: boolean;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  listHeader?: React.ReactElement | null;
  onBeforeNavigate?: () => void;
}

const LivestreamsRoute: React.FC<LivestreamsRouteProps> = ({
  address,
  listRef,
  showCreator = true,
  onScroll,
  listHeader,
  onBeforeNavigate,
}) => {
  const cinematicPhone = useCinematicPhone();
  return (
    <CompactVideoInfiniteList
      cinematic={cinematicPhone && !!listHeader}
      listRef={listRef}
      address={address || FALLBACK_ADDRESS}
      variant="live"
      enablePreview={false}
      bottomPadding={TAB_BAR_PAGE_END}
      showCreator={showCreator}
      onScroll={onScroll}
      ListHeaderComponent={listHeader}
      onBeforeNavigate={onBeforeNavigate}
    />
  );
};

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins); that should not rebuild this tab and its list.
export default React.memo(LivestreamsRoute);
