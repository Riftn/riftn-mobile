/**
 * Posts as Scroller tiles, two to a row: a tall picture with its views and
 * length on it, the words and the person under it. Explore and search draw
 * their posts this way under Scroller. Twin of web's ScrollerTiles.
 */
import React, { memo, useCallback, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import SmartImage from "../common/SmartImage";
import MatureTileCover, { useMatureCovered } from "../Home/MatureTileCover";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import SkeletonBlock from "../Feed/SkeletonBlock";
import { faceOf } from "../Home/FeedViewParts";
import { resolveContentType } from "../Home/FeedCard";
import { ScreenNames } from "../../navigation/ScreenNames";
import { getNFT } from "../../services/nft.service";
import { getUnifiedFeed, type FeedPostType, type UnifiedFeedItem } from "../../services/feed.unified.service";
import { newRows, nextFeedPage } from "../../libs/feed-pages";
import { formatCount } from "../../libs/format-count";
import { openPostInFeedHost } from "../../libs/feedPostHost";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { seedPostDetail, warmRequest } from "../../libs/navPrefetch";
import { growingPage, MOST_TILES } from "../../libs/pageLead";

export const WALL_SIDE = 8;
const WALL_GAP = 8;
const PAGE = 20;

const idOf = (item: UnifiedFeedItem) => String(item.tokenId ?? item.id);

/** Same posts, reordered so one creator's sit apart where the page allows it. */
export function spreadCreators<T>(items: T[], creator: (item: T) => string | undefined, gap = 4): T[] {
  const left = [...items];
  const out: T[] = [];
  while (left.length) {
    const recent = out.slice(-gap).map(creator);
    const next = left.findIndex((item) => !recent.includes(creator(item)));
    out.push(...left.splice(Math.max(next, 0), 1));
  }
  return out;
}

/** Two posts to a row; a post stands on the wall once. */
export function wallRows(items: UnifiedFeedItem[]): UnifiedFeedItem[][] {
  const unique = [...new Map(items.map((item) => [idOf(item), item])).values()];
  const rows: UnifiedFeedItem[][] = [];
  for (let i = 0; i < unique.length; i += 2) rows.push(unique.slice(i, i + 2));
  return rows;
}

export const wallRowKey = (row: UnifiedFeedItem[]) => row.map(idOf).join("-");

/** Explore's wall: what is popular now, or the newest posts of one topic. Other themes draw a topic as `cards`. */
export function useScrollerWall(enabled: boolean, category: string | null, postType: FeedPostType, cards = false) {
  const most = cards ? undefined : MOST_TILES;
  const query = useInfiniteQuery({
    queryKey: ["scroller-wall", postType, category, cards],
    queryFn: async ({ pageParam }) => {
      const asked = growingPage(pageParam - 1, PAGE, most);
      const page = await getUnifiedFeed({
        postType,
        category: category ?? undefined,
        sortBy: category ? "createdAt" : "score",
        sortOrder: "desc",
        limit: asked.limit,
        page: asked.page + 1,
      });
      if (page.status === false) throw new Error("Topic request failed");
      return page;
    },
    initialPageParam: 1,
    getNextPageParam: (last, _all, page) => nextFeedPage(last, page, growingPage(page - 1, PAGE, most).limit),
    enabled,
    staleTime: 2 * 60 * 1000,
  });
  const items = useMemo(() => {
    const rows: UnifiedFeedItem[] = [];
    for (const page of query.data?.pages ?? []) {
      const landed = newRows(rows, page.result ?? [], idOf);
      rows.push(...(cards ? landed : spreadCreators(landed, (item) => item.minter)));
    }
    return rows;
  }, [query.data, cards]);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const loadMore = useCallback(() => {
    if (enabled && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [enabled, hasNextPage, isFetchingNextPage, fetchNextPage]);
  return { items, loading: enabled && query.isPending, failed: query.isLoadingError && !items.length, retry: query.refetch, loadMore };
}

/** Opens a post from its tile the way a card's caption does. */
export function useOpenTile() {
  const navigation = useNavigation<any>();
  return useCallback((item: UnifiedFeedItem) => {
    const id = item.tokenId ?? item.id;
    if (id == null) return;
    seedPostDetail(id, item);
    warmRequest(`nft:${id}`, () => getNFT(id as number));
    if (resolveContentType(item) === "image" && openPostInFeedHost(id)) return;
    navigation.navigate(ScreenNames.FeedDetail, { postId: String(id) });
  }, [navigation]);
}

const Tile = memo(function Tile({ item, width, onOpen, onHold }: {
  item: UnifiedFeedItem;
  width: number;
  onOpen: (item: UnifiedFeedItem) => void;
  onHold: (item: UnifiedFeedItem) => void;
}) {
  const { t } = useTranslation();
  const face = useMemo(() => faceOf(item, "", width), [item, width]);
  const locked = !!(item as { isLocked?: boolean; isUnlocked?: boolean }).isLocked && !(item as { isUnlocked?: boolean }).isUnlocked;
  const covered = useMatureCovered(item.contentRating);
  const open = useCallback(() => onOpen(item), [onOpen, item]);
  const hold = useCallback(() => onHold(item), [onHold, item]);
  return (
    <Pressable
      onPress={open}
      onLongPress={hold}
      accessibilityRole="button"
      accessibilityLabel={face.title || face.channel}
      style={({ pressed }) => ({ width, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={[styles.art, { height: Math.round((width * 4) / 3) }]}>
        {covered ? <MatureTileCover /> : face.cover ? (
          <SmartImage source={{ uri: face.cover }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={face.cover} transition={0} blurRadius={locked ? 24 : 0} />
        ) : face.poster ? (
          <Text style={styles.poster} numberOfLines={7}>{face.poster}</Text>
        ) : null}
        {!face.cover && face.audio ? <View style={styles.middle}><Icon name="Music" size={36} color="#A7A7AE" /></View> : null}
        <KeepDarkScope>
          <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)"]} style={styles.shade} />
          {locked && !covered ? <View style={styles.middle}><Icon name="Lock" size={26} color="#FFFFFF" /></View> : null}
          {face.live ? <View style={styles.live}><Text style={styles.liveText}>{t("feedView.live", "LIVE")}</Text></View> : null}
          <View style={styles.views}>
            <Icon name="Play" size={13} color="#FFFFFF" />
            <Text style={styles.number}>{formatCount(face.views)}</Text>
          </View>
          {face.duration ? <Text style={[styles.number, styles.length]}>{face.duration}</Text> : null}
        </KeepDarkScope>
      </View>
      {face.title && face.cover ? <Text style={styles.words} numberOfLines={1}>{face.title}</Text> : null}
      <View style={styles.by}>
        <Avatar uri={face.avatar} size={18} name={face.channel} />
        <Text style={styles.name} numberOfLines={1}>{face.channel}</Text>
      </View>
    </Pressable>
  );
});

export const ScrollerTileRow = memo(function ScrollerTileRow({ items, screenWidth, onOpen, onHold }: {
  items: UnifiedFeedItem[];
  screenWidth: number;
  onOpen: (item: UnifiedFeedItem) => void;
  onHold: (item: UnifiedFeedItem) => void;
}) {
  const width = Math.floor((screenWidth - WALL_SIDE * 2 - WALL_GAP) / 2);
  return (
    <View style={styles.row}>
      {items.map((item) => <Tile key={idOf(item)} item={item} width={width} onOpen={onOpen} onHold={onHold} />)}
    </View>
  );
});

/** The wall before its posts arrive, at the same size. */
export function ScrollerWallLoading({ screenWidth, rows = 3 }: { screenWidth: number; rows?: number }) {
  const width = Math.floor((screenWidth - WALL_SIDE * 2 - WALL_GAP) / 2);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={styles.row}>
          {[0, 1].map((i) => (
            <View key={i} style={{ width }}>
              <SkeletonBlock style={{ height: Math.round((width * 4) / 3), borderRadius: 8 }} />
              <SkeletonBlock style={{ height: 12, borderRadius: 4, marginTop: 10 }} />
              <SkeletonBlock style={{ height: 12, borderRadius: 4, marginTop: 10, width: "55%" }} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: WALL_GAP, paddingHorizontal: WALL_SIDE, marginBottom: 14 },
  art: { borderRadius: 8, overflow: "hidden", backgroundColor: "#1F1F22" },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "38%" },
  middle: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  poster: { padding: 14, color: "#FFFFFF", fontSize: 15.5, lineHeight: 22, fontWeight: "700" },
  live: { position: "absolute", left: 8, top: 8, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, backgroundColor: "#FE2C55" },
  liveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  views: { position: "absolute", left: 10, bottom: 9, flexDirection: "row", alignItems: "center", gap: 5 },
  length: { position: "absolute", right: 10, bottom: 9 },
  number: { color: "#FFFFFF", fontSize: 13, lineHeight: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  words: { marginTop: 8, color: "#FFFFFF", fontSize: 14.5, lineHeight: 19, fontWeight: "600" },
  by: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 5 },
  name: { flexShrink: 1, color: "#A7A7AE", fontSize: 13.5, lineHeight: 18 },
});
