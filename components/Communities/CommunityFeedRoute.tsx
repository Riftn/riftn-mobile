import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import React, { useCallback, useMemo, useRef } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useQueryClient } from '@tanstack/react-query';
import { getNFT } from '../../services/nft.service';
import { listCommunityPostShares, removeCommunityPost } from '../../services/community-posts.service';
import { newestFirst, postTime, resolveCommunityPosts } from '../../libs/community-posts-core';
import { toastError } from '../../libs/toast';
import InfiniteFeed, { type InfiniteFeedRenderItemInfo } from "../Feed/InfiniteFeed";
import FeedCard from "../Home/FeedCard";
import { PageEmpty } from "../page/PageKit";
import { getFeedNFTs } from "../../services/feed.service";
import type { GetNFTsResponse, GetNFTsResult } from "../../services/nft.service";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { useAuthState } from "../../context/AuthContext";
import { useTranslation } from "react-i18next";

/** Posts keep a margin; the community's banner and tabs above them run edge to edge, as on every other tab. */
const GUTTER = 16;

/** The newest posts members added from elsewhere; each page of tagged posts takes the ones from its own days. */
const ADDED_POSTS = 200;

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
  // Where each page of tagged posts ended, so an added post lands on the page its date belongs to.
  const endedAt = useRef<Record<number, number>>({});
  const fetchPage = useCallback(
    async (page: number, unit: number): Promise<GetNFTsResponse> => {
      const [res,shares] = await Promise.all([getFeedNFTs({
        category: communitySlug,
        unit,
        page,
        sortMode: "new",
      }),listCommunityPostShares(communityId,wallet,0,ADDED_POSTS)]);
      const found = res.result || [];
      const more = found.length===unit;
      const start = page>0 ? endedAt.current[page-1] ?? 0 : Infinity;
      const end = more ? postTime(found[unit-1].createdAt) : -1;
      endedAt.current[page] = end;
      const due = shares.filter(row=>postTime(row.created_at)<start && postTime(row.created_at)>=end);
      const originals = await resolveCommunityPosts(due.map(row=>String(row.token_id)),async id=>(await getNFT(id,{allowAnonymous:!wallet})).result);
      const byId=new Map(shares.map(row=>[String(row.token_id),row]));
      const filtered = found.filter((item) => {
        if (byId.has(String(item.tokenId ?? item.id))) return false;
        const minter = (item.minter || (item as any).minterUser?.address || "").toLowerCase();
        return !minter || memberAddresses.has(minter);
      });
      const addedAt=(item:GetNFTsResult)=>byId.get(String(item.tokenId??item.id))?.created_at;
      const result=newestFirst([...(originals as GetNFTsResult[]),...filtered],item=>addedAt(item)??item.createdAt).map(item=>({
        ...item,communitySharedBy:byId.get(String(item.tokenId??item.id))?.shared_by,
      }));
      return { result:result as GetNFTsResult[],hasMore:more };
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
      <PageEmpty icon="communities" title={t(isMember ? "communities.noPostsYet" : "communities.joinToSeePosts")} />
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
        contentContainerStyle={{ paddingBottom: TAB_BAR_PAGE_END, paddingHorizontal: GUTTER }}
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
