import React, { useCallback, useMemo } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useQueryClient } from '@tanstack/react-query';
import { getNFT } from '../../services/nft.service';
import { listCommunityPostShares, removeCommunityPost } from '../../services/community-posts.service';
import { resolveCommunityPosts, uniqueCommunityPosts } from '../../libs/community-posts-core';
import { toastError } from '../../libs/toast';
import InfiniteFeed, { type InfiniteFeedRenderItemInfo } from "../Feed/InfiniteFeed";
import FeedCard from "../Home/FeedCard";
import { getFeedNFTs } from "../../services/feed.service";
import type { GetNFTsResponse, GetNFTsResult } from "../../services/nft.service";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { useAuthState } from "../../context/AuthContext";
import { useTranslation } from "react-i18next";

/** Posts keep a margin; the community's banner and tabs above them run edge to edge, as on every other tab. */
const GUTTER = 16;

interface Props {
  communityId: string;
  wallet: string | null;
  canModerate: boolean;
  communitySlug: string;
  memberAddresses: Set<string>;
  isMember: boolean;
  listHeader?: React.ReactNode;
}

/**
 * Community posts feed — fetches posts tagged with the community slug (category)
 * and filters to member-only posts, matching the web CommunityFeed.
 */
const CommunityFeedRoute: React.FC<Props> = ({
  communityId,
  wallet,
  canModerate,
  communitySlug,
  memberAddresses,
  isMember,
  listHeader,
}) => {
  const { isSignedIn } = useAuthState();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const fetchPage = useCallback(
    async (page: number, unit: number): Promise<GetNFTsResponse> => {
      const [res,shares] = await Promise.all([getFeedNFTs({
        category: communitySlug,
        unit,
        page,
        sortMode: "new",
      }),listCommunityPostShares(communityId,wallet,page,unit)]);
      const originals = await resolveCommunityPosts(shares.map(row=>String(row.token_id)),async id=>(await getNFT(id,{allowAnonymous:!wallet})).result);
      const byId=new Map(shares.map(row=>[String(row.token_id),row]));
      const filtered = (res.result || []).filter((item) => {
        const minter = (item.minter || (item as any).minterUser?.address || "").toLowerCase();
        return !minter || memberAddresses.has(minter);
      });
      const result=uniqueCommunityPosts([...originals,...filtered],item=>String(item.tokenId??item.id)).map(item=>({
        ...item,communitySharedBy:byId.get(String(item.tokenId??item.id))?.shared_by,
      }));
      return { result:result as GetNFTsResult[],hasMore:(res.result?.length??0)===unit || shares.length===unit };
    },
    [communityId,communitySlug, memberAddresses,wallet],
  );

  // Stable digest of the roster for the feed's cache key. Sorted so an
  // insertion-order change alone doesn't invalidate the cache.
  const memberKey = useMemo(
    () => Array.from(memberAddresses).sort().join(","),
    [memberAddresses],
  );

  const emptyComponent = useMemo(
    () => (
      <View className="items-center py-10 px-6">
        <Text className="text-theme-neutrals-400 text-sm text-center">
          {isMember
            ? t("communities.noPostsYet", "No posts in this community yet.")
            : t("communities.joinToSeePosts", "Join the community to see member posts.")}
        </Text>
      </View>
    ),
    [isMember, t],
  );

  // Stable identity: InfiniteFeed's own renderItem useCallback lists this in
  // its deps, so a fresh arrow per render invalidated it and re-rendered every
  // cell in the window on any re-render of this route.
  const renderItem = useCallback(
    ({ item, isVisible, isAutoplayActive }: InfiniteFeedRenderItemInfo) => (
      <View>
      {wallet && (item as any).communitySharedBy && (canModerate || (item as any).communitySharedBy===wallet.toLowerCase()) && (
        <TouchableOpacity accessibilityRole="button" className="py-2" onPress={async()=> {
          try {
            await removeCommunityPost(communityId,wallet,String(item.tokenId??item.id));
            await qc.invalidateQueries({queryKey:['infinite-feed','community-feed',communityId]});
          } catch {toastError(t('communities.existingPost.failed'));}
        }}><Text className="text-xs text-theme-neutrals-400 underline">{t('communities.existingPost.remove')}</Text></TouchableOpacity>
      )}
      <FeedCard
        item={item as UnifiedFeedItem}
        isVisible={isVisible}
        isAutoplayActive={isAutoplayActive}
      />
      </View>
    ),
    [communityId,wallet,canModerate,qc,t],
  );

  return (
    <View className="flex-1">
      <InfiniteFeed
        insideNavigatorScreen={false}
        // memberAddresses is applied as a client-side filter inside fetchPage,
        // so it belongs in the key too — otherwise a membership change would
        // keep serving pages filtered against the old roster.
        cacheKey={["community-feed", communityId,communitySlug,memberKey,wallet]}
        fetchPage={fetchPage}
        pageSize={20}
        isSignedIn={isSignedIn}
        contentContainerStyle={{ paddingBottom: 80, paddingHorizontal: GUTTER }}
        enableBackToTop={false}
        headerComponent={listHeader ? <View style={{ marginHorizontal: -GUTTER, marginBottom: 8 }}>{listHeader}</View> : undefined}
        emptyComponent={emptyComponent}
        // isVisible must be forwarded or FeedCard falls back to its own
        // `true` default and every windowed row attaches a video player.
        renderItem={renderItem}
      />
    </View>
  );
};

export default CommunityFeedRoute;
