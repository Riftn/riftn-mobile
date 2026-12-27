/**
 * The Collected tab on a profile: every NFT the wallet holds on every chain,
 * Polygon included. Twin of the riftn-web profile Collected tab.
 */
import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import React from "react";
import { View } from "react-native";
import CollectedGrid from "../NftMarket/CollectedGrid";
import { PaneAnimatedScrollView } from "./profilePaneScroll";

export default function CollectedRoute({ address, isOwnProfile, listHeader, onScroll }: {
  address?: string;
  isOwnProfile?: boolean;
  listHeader?: React.ReactElement | null;
  onScroll?: any;
}) {
  return (
    <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
      {listHeader}
      {address ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: TAB_BAR_PAGE_END }}>
          <CollectedGrid key={address} address={address} own={!!isOwnProfile} showSwitch horizontalInset={12} />
        </View>
      ) : null}
    </PaneAnimatedScrollView>
  );
}
