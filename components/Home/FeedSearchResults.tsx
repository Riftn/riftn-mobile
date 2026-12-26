import { spaceMusicArtists } from './spaceMusicArtists';
import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet, FlatList, ScrollView, ActivityIndicator, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeInDown, ReduceMotion, ZoomIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Icon, { type IconName } from "../ui/Icon";
import { getUnifiedFeed, type UnifiedFeedItem, type UnifiedFeedParams } from "../../services/feed.unified.service";
import { searchAccounts } from "../../services/search.service";
import MatureTileCover, { useMatureCovered } from "./MatureTileCover";
import { buildFeedImageUrls, getAvatarUrl, getImageUrl } from "../../libs/misc";
import { secondsToHMMSS } from "../../libs/date.util";
import { flattenFeedPages } from "../../libs/feed-pages";
import type { FeedSearchTab } from "../../libs/feed-search";
import { ScreenNames } from "../../navigation/ScreenNames";
import { TAB_BAR_CONTENT_INSET } from "../../navigation/tabBarLayout";
import { useAppTheme } from "../../context/ThemeContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import MusicSearchShelves, { useMusicSearchShelves, type MusicSearchExtras } from "./MusicSearchShelves";
import { avatarRadius } from "../../libs/avatar-shape";
import { personName, personHandle } from "../../libs/person-name";
import { holdPerson } from "../../libs/item-menu";
import { growingPage, PAGE_LEAD } from "../../libs/pageLead";
import { nextFeedPage } from "../../libs/feed-pages";
import { useAskAhead } from "../../hooks/useAskAhead";
import { useWarmAhead } from "../../hooks/useWarmAhead";
import { isTransformReachable } from "../../libs/cdnImage";

/**
 * The grid the feed turns into while its pill is a search box, as on web:
 * photos as a mosaic, videos as small 16:10 tiles, shorts as 9:16 tiles that
 * open the swipe viewer, music as cover tiles, and Home as everything with
 * matching people first. `params` already carry the
 * feed's filters (libs/feed-search).
 */

const PAGE_SIZE = 24;
/** The biggest page: whole mosaic blocks, and under the hundred the server stops at. */
const MOST = PAGE_SIZE * 4;
/** Posts still to be drawn when the next page is asked for: a hard flick passes about sixty. */
const POSTS_AHEAD = 72;
const GAP = 4;
const SIDE = 8;
/** Fixed bar heights, so the waveform on audio covers is the same every render. */
const WAVE = [38, 62, 45, 80, 55, 92, 48, 70, 35, 66, 84, 52, 40, 74, 58, 30];
const KIND_ICON: Partial<Record<string, IconName>> = { video: "Video", "feed-images": "Image", "feed-audio": "Mic", live: "Radio" };

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

function imageOf(item: UnifiedFeedItem, size: number): string {
  const urls: string[] = Array.isArray(item.imageUrls) ? item.imageUrls : [];
  if (urls.length > 0) return buildFeedImageUrls([urls[0]], size)[0] || "";
  return getImageUrl(item.imageUrl || (item as any).thumbnailUrl || "", size);
}

/** Most audio posts have no cover: the creator's picture, else a tint of their own. */
function audioCover(item: UnifiedFeedItem, size: number): { uri: string; tint: string } {
  const own = imageOf(item, size);
  const avatar = (item as any).minterAvatarUrl ? getAvatarUrl((item as any).minterAvatarUrl, size) : "";
  const hue = (Number(item.tokenId) * 47) % 360;
  return { uri: own || (avatar !== "default-avatar" ? avatar : ""), tint: `hsl(${hue}, 50%, 30%)` };
}

const titleOf = (item: UnifiedFeedItem) => (item as any).name || item.description || "";
const handleOf = (item: UnifiedFeedItem) => (item as any).minterUsername || (item as any).mintername || (item as any).minterDisplayName || "";

/** A picture fades in over its tile once it has loaded, never popping in. */
const Pic = ({ uri, rating }: { uri: string; rating?: string }) => (useMatureCovered(rating) ? <MatureTileCover /> : (
  <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={{ duration: 420, effect: "cross-dissolve", timing: "ease-out" }} />
));

/** Placeholder tile: a soft light sweeps across it, as on web. */
const ShimmerTile = ({ width, height, radius = 8, delay = 0, lens }: { width: number; height: number; radius?: number; delay?: number; lens?: boolean }) => {
  const x = useSharedValue(-1);
  useEffect(() => {
    x.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1, false);
  }, [x]);
  const sweep = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * width * 1.5 }] }));
  return (
    <Animated.View entering={tileEntering(delay, lens)} style={{ width, height, borderRadius: radius, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" }}>
      <Animated.View style={[StyleSheet.absoluteFill, sweep]}>
        <LinearGradient colors={["transparent", "rgba(255,255,255,0.10)", "transparent"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </Animated.View>
  );
};

/** Tiles fade up one after another; under the lens they grow out of it instead. */
function tileEntering(order: number, lens?: boolean) {
  const delay = Math.min(order, 14) * 50;
  return (lens ? ZoomIn.springify().damping(26).stiffness(170) : FadeInDown.duration(420).easing(Easing.out(Easing.cubic)))
    .delay(delay)
    .reduceMotion(ReduceMotion.System);
}

/** Photo mosaic, 3 across: a 2x2 "big" beside two squares, then a 1x2 "tall"
 * beside four, then both again mirrored. Blocks of 3 and 5 posts. */
const BLOCKS: Array<{ size: number; kind: "big" | "tall"; flip: boolean }> = [
  { size: 3, kind: "big", flip: false },
  { size: 5, kind: "tall", flip: false },
  { size: 3, kind: "big", flip: true },
  { size: 5, kind: "tall", flip: true },
];
/** Posts in one round of blocks, and which of them stand two tiles tall. */
const MOSAIC_CYCLE = 16;
const MOSAIC_LEADS = new Set([0, 3, 8, 11]);
type MosaicRow = { key: string; kind: "big" | "tall"; flip: boolean; items: UnifiedFeedItem[]; start: number };
function toMosaic(items: UnifiedFeedItem[]): MosaicRow[] {
  const rows: MosaicRow[] = [];
  let i = 0;
  let b = 0;
  while (i < items.length) {
    const block = BLOCKS[b % BLOCKS.length];
    rows.push({ key: `${b}-${items[i].tokenId}`, kind: block.kind, flip: block.flip, items: items.slice(i, i + block.size), start: i });
    i += block.size;
    b += 1;
  }
  return rows;
}

const Wave = () => (
  <View pointerEvents="none" style={styles.wave}>
    {WAVE.map((h, k) => <View key={k} style={[styles.waveBar, { height: `${h}%` }]} />)}
  </View>
);

// Stable list props: a new function or style object on each render makes
// FlatList draw every row again.
const mosaicKey = (row: MosaicRow) => row.key;
const tileKey = (item: UnifiedFeedItem) => String(item.tokenId);
const COLUMN_WRAPPER = { gap: GAP };

type EnterFor = (id: string, index: number) => ReturnType<typeof tileEntering> | undefined;

interface GridTileProps {
  item: UnifiedFeedItem;
  index: number;
  layout: FeedSearchTab;
  tile: number;
  fg: string;
  dim: string;
  border: string;
  onOpen: (item: UnifiedFeedItem) => void;
  onOpenShort: (index: number) => void;
  enterFor: EnterFor;
}

/**
 * One tile of the shorts, videos or music grid. Memoised because a FlatList
 * with columns hands each row a new array on every list render, so nothing
 * above the tile can stop it drawing again on each keystroke.
 */
const GridTile = memo(function GridTile({ item, index, layout, tile, fg, dim, border, onOpen, onOpenShort, enterFor }: GridTileProps) {
  if (layout === "shorts") {
    const thumb = imageOf(item, Math.round(tile * 2));
    return (
      <Animated.View entering={enterFor(String(item.tokenId), index)}>
        <Pressable onPress={() => onOpenShort(index)} style={[styles.short, { width: tile, height: tile * 16 / 9 }]}>
          {thumb ? <Pic uri={thumb} rating={item.contentRating} /> : null}
          <LinearGradient colors={["transparent", "rgba(0,0,0,0.7)"]} style={styles.shortShade} pointerEvents="none" />
          <Text numberOfLines={1} style={styles.shortBy}>@{handleOf(item)}</Text>
        </Pressable>
      </Animated.View>
    );
  }
  if (layout === "videos") {
    const thumb = imageOf(item, Math.round(tile));
    const duration = item.videoDuration ? secondsToHMMSS(item.videoDuration) : undefined;
    return (
      <Animated.View entering={enterFor(String(item.tokenId), index)}>
        <Pressable onPress={() => onOpen(item)} style={{ width: tile }}>
          <View style={[styles.videoThumb, { height: tile * 0.625 }]}>
            {thumb ? <Pic uri={thumb} rating={item.contentRating} /> : null}
            {duration ? <Text className="dark-surface" style={styles.duration}>{duration}</Text> : null}
          </View>
          <Text numberOfLines={1} style={[styles.title, { color: fg }]}>{titleOf(item)}</Text>
          <Text numberOfLines={1} style={[styles.by, { color: dim }]}>@{handleOf(item)}</Text>
        </Pressable>
      </Animated.View>
    );
  }
  if (layout === "music") {
    const cover = audioCover(item, Math.round(tile));
    return (
      <Animated.View entering={enterFor(String(item.tokenId), index)}>
      <Pressable onPress={() => onOpen(item)} style={[styles.audioCard, { width: tile, borderColor: border }]}>
        <View style={{ width: tile, height: tile, backgroundColor: cover.tint }}>
          {cover.uri ? <Pic uri={cover.uri} rating={item.contentRating} /> : null}
          <View style={styles.coverShade} />
          <Wave />
          <View style={styles.play}><Icon name="Play" size={11} color="#000000" /></View>
        </View>
        <Text numberOfLines={1} style={[styles.title, styles.audioText, { color: fg }]}>{titleOf(item)}</Text>
        <Text numberOfLines={1} style={[styles.by, styles.audioText, { color: dim, paddingBottom: 6 }]}>@{handleOf(item)}</Text>
      </Pressable>
      </Animated.View>
    );
  }
  return null;
});

interface Props {
  tab: FeedSearchTab;
  query: string;
  params: UnifiedFeedParams;
  topInset: number;
  onSearchEverything: () => void;
  /** Music only: matching stages and radio stations shown above the grid. */
  extras?: MusicSearchExtras;
  /** The colour themes' lens: tiles grow out of it instead of fading up. */
  lens?: boolean;
  /** Tells the lens to spin its rim while a search is on its way. */
  onLoadingChange?: (loading: boolean) => void;
}

/** Music also searches stages and radio stations. */
const MusicFeedSearchResults: React.FC<Props> = (props) => {
  const extras = useMusicSearchShelves(useDebounced(props.query.trim(), 250));
  return <FeedSearchResultsGrid {...props} extras={extras} />;
};

const FeedSearchResults: React.FC<Props> = (props) =>
  props.tab === "music" ? <MusicFeedSearchResults {...props} /> : <FeedSearchResultsGrid {...props} />;

const FeedSearchResultsGrid: React.FC<Props> = ({ tab, query, params, topInset, onSearchEverything, extras, lens, onLoadingChange }) => {
  const { t: _copy } = _useCopy();
  const navigation = useNavigation<any>();
  const { showUserProfile } = useUserProfileSheet();
  const { colors, accent } = useAppTheme();
  const { width } = useWindowDimensions();
  const q = useDebounced(query.trim(), 250);
  const typing = q !== query.trim();
  // Text results use the same mosaic as Home (text posts draw as text tiles).
  const layout: FeedSearchTab = tab === "text" ? "home" : tab;
  const cols = layout === "images" || layout === "home" || layout === "shorts" ? 3 : 2;
  const tile = (width - SIDE * 2 - GAP * (cols - 1)) / cols;

  const searchParams = useMemo(() => ({ ...params, search: q }), [params, q]);
  const feed = useInfiniteQuery({
    queryKey: ["feed-search", searchParams],
    queryFn: ({ pageParam }) => {
      const asked = growingPage(pageParam - 1, PAGE_SIZE, MOST);
      return getUnifiedFeed({ ...searchParams, limit: asked.limit, page: asked.page + 1 });
    },
    initialPageParam: 1,
    enabled: q.length > 0,
    getNextPageParam: (last, _all, lastParam) =>
      nextFeedPage(last, lastParam, growingPage(lastParam - 1, PAGE_SIZE, MOST).limit),
    staleTime: 60_000,
  });
  const people = useQuery({
    queryKey: ["feed-search-people", q],
    queryFn: () => searchAccounts(q, { limit: 10 }),
    enabled: tab === "home" && q.length >= 2,
    staleTime: 60_000,
  });

  // Shorts leaves pay-per-view out of its grid, so its search does too.
  const items = useMemo<UnifiedFeedItem[]>(() => {
    const pages = feed.data?.pages ?? [];
    const ordered = tab === "music"
      ? pages.map(page => ({ ...page, result: spaceMusicArtists(page.result ?? [], params) }))
      : pages;
    const all = flattenFeedPages<UnifiedFeedItem>(ordered, () => false);
    return tab === "shorts" ? all.filter((item) => !(item as any).streamInfo?.isPayPerView) : all;
  }, [feed.data, tab, params]);
  const accounts = people.data?.items ?? [];
  const mosaic = layout === "images" || layout === "home";
  const rows = useMemo(() => (mosaic ? toMosaic(items) : []), [mosaic, items]);
  const total = Math.max(feed.data?.pages[0]?.pagination?.totalCount ?? 0, items.length);
  // The first tiles animate in, once each: scrolling back up shows them still.
  // Later pages are drawn as they are. A flick reached them mid-fade and saw
  // empty squares.
  const seen = useRef(new Set<string>());
  const seenFor = useRef("");
  const reading = useRef(false);
  const startReading = useCallback(() => { reading.current = true; }, []);
  if (seenFor.current !== `${tab}|${q}`) {
    seenFor.current = `${tab}|${q}`;
    seen.current = new Set();
    reading.current = false;
  }
  const enterFor = useCallback<EnterFor>((id, index) => {
    if (index >= PAGE_SIZE || seen.current.has(id)) return undefined;
    seen.current.add(id);
    return tileEntering(index, lens);
  }, [lens]);
  const open = useCallback((item: UnifiedFeedItem) => navigation.navigate(ScreenNames.FeedDetail, { tokenId: item.tokenId }), [navigation]);
  // A short opens the swipe viewer on the matches, which keeps paging through them.
  // Reads the matches at tap time, so a new page does not hand every tile a new handler.
  const viewerData = useRef({ items, searchParams });
  viewerData.current = { items, searchParams };
  const openShort = useCallback((index: number) => {
    const current = viewerData.current;
    navigation.navigate(ScreenNames.ShortsViewer, {
      initialIndex: index,
      initialItems: current.items,
      initialPage: Math.max(1, Math.floor(current.items.length / 20)),
      feedParams: current.searchParams,
    });
  }, [navigation]);

  const fg = colors.foreground;
  const dim = colors.mutedForeground;
  const border = colors.border;
  const content = useMemo(
    () => ({ paddingTop: topInset + 4, paddingHorizontal: SIDE, paddingBottom: TAB_BAR_CONTENT_INSET + 24 }),
    [topInset],
  );
  const rowGap = layout === "videos" ? 10 : GAP;
  const mosaicContent = useMemo(() => [content, { gap: GAP }], [content]);
  const gridContent = useMemo(() => [content, { gap: rowGap }], [content, rowGap]);
  // Intl grouping is slow on Hermes; the count only changes with the results.
  const totalLabel = useMemo(() => total.toLocaleString(), [total]);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;
  const onEnd = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage().catch(() => {});
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const postDrawn = useAskAhead(items.length, onEnd, POSTS_AHEAD);
  const pictureAt = useCallback((index: number) => {
    // While the resizer is unreachable these are full-size originals: too big to fetch early.
    if (!isTransformReachable()) return null;
    const wide = mosaic ? MOSAIC_LEADS.has(index % MOSAIC_CYCLE) : layout === "shorts";
    return imageOf(items[index], Math.round(wide ? tile * 2 + (mosaic ? GAP : 0) : tile));
  }, [items, mosaic, layout, tile]);
  const pictureReached = useWarmAhead(items.length, pictureAt);
  const drawn = useCallback((index: number) => {
    // A search asks for what fills the screen. The rest once a finger moves it.
    if (reading.current) postDrawn(index);
    pictureReached(index);
  }, [postDrawn, pictureReached]);

  // The list's render functions keep their identity while the box is typed
  // in, so the tiles on screen are not drawn again for every letter.
  const renderItem = useCallback(
    ({ item, index }: { item: UnifiedFeedItem; index: number }) => {
      drawn(index);
      return (
        <GridTile item={item} index={index} layout={layout} tile={tile} fg={fg} dim={dim} border={border}
          onOpen={open} onOpenShort={openShort} enterFor={enterFor} />
      );
    },
    [layout, tile, fg, dim, border, open, openShort, enterFor, drawn],
  );

  const renderSquare = useCallback((item: UnifiedFeedItem, index: number, w: number, h: number) => {
    const uri = imageOf(item, Math.round(Math.max(w, h)));
    const audio = (item.postType === "feed-audio" || (item.postType as string) === "audio") && !uri;
    const kind = tab === "home" ? KIND_ICON[item.postType] : undefined;
    return (
      <Animated.View key={String(item.tokenId)} entering={enterFor(String(item.tokenId), index)}>
      <Pressable onPress={() => open(item)} style={[styles.square, { width: w, height: h, borderColor: border }]}>
        {audio ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: audioCover(item, Math.round(tile)).tint }]}><Wave /></View>
        ) : uri ? (
          <Pic uri={uri} rating={item.contentRating} />
        ) : (
          <View style={styles.textTile}>
            <Text numberOfLines={1} style={[styles.by, { color: dim }]}>@{handleOf(item)}</Text>
            <Text numberOfLines={5} style={[styles.textBody, { color: fg }]}>{titleOf(item)}</Text>
          </View>
        )}
        {kind && (uri || audio) ? <View className="dark-surface" style={styles.kind}><Icon name={kind} size={10} color="#FFFFFF" /></View> : null}
      </Pressable>
      </Animated.View>
    );
  }, [tab, tile, fg, dim, border, open, enterFor]);

  const renderRow = useCallback(({ item: row }: { item: MosaicRow }) => {
    const big = tile * 2 + GAP;
    drawn(row.start);
    const [lead, ...rest] = row.items;
    const at = (k: number) => row.start + k;
    const leadTile = renderSquare(lead, at(0), row.kind === "big" ? big : tile, big);
    const side = row.kind === "big" ? (
      <View style={{ gap: GAP }}>{rest.map((it, k) => renderSquare(it, at(k + 1), tile, tile))}</View>
    ) : (
      <View style={[styles.wrap, { width: big }]}>{rest.map((it, k) => renderSquare(it, at(k + 1), tile, tile))}</View>
    );
    return <View style={[styles.row, row.flip && styles.rowFlip]}>{leadTile}{side}</View>;
  }, [tile, renderSquare, drawn]);

  const extraCount = (extras?.stages.length ?? 0) + (extras?.stations.length ?? 0);
  const loading = extraCount === 0 && (feed.isLoading || (typing && items.length === 0) || (!!extras?.isLoading && items.length === 0));
  const stale = typing || (feed.isFetching && !feed.isFetchingNextPage);
  const spinColor = accent ? `rgb(${accent.join(",")})` : fg;
  useEffect(() => { onLoadingChange?.(loading || stale); }, [loading, stale, onLoadingChange]);
  useEffect(() => () => onLoadingChange?.(false), [onLoadingChange]);
  if (loading) {
    const big = tile * 2 + GAP;
    return (
      <View style={[StyleSheet.absoluteFill, content]} pointerEvents="none">
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={spinColor} style={styles.spin} />
          <Text style={[styles.status, { color: dim }]}>{_copy("copy.90f1afe66801", { defaultValue: "Searching for “{{query}}”…", query: query.trim() })}</Text>
        </View>
        {mosaic ? (
          <View style={{ gap: GAP }}>
            <View style={styles.row}>
              <ShimmerTile width={big} height={big} lens={lens} />
              <View style={{ gap: GAP }}><ShimmerTile width={tile} height={tile} delay={1} lens={lens} /><ShimmerTile width={tile} height={tile} delay={2} lens={lens} /></View>
            </View>
            <View style={styles.row}>
              <ShimmerTile width={tile} height={big} delay={3} lens={lens} />
              <View style={[styles.wrap, { width: big }]}>
                {[4, 5, 6, 7].map((d) => <ShimmerTile key={d} width={tile} height={tile} delay={d} lens={lens} />)}
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.wrap}>
            {Array.from({ length: cols * 3 }, (_, i) => (
              <ShimmerTile key={i} delay={i} lens={lens} width={tile} height={layout === "videos" ? tile * 0.625 : layout === "shorts" ? tile * 16 / 9 : tile} radius={layout === "music" ? 12 : 8} />
            ))}
          </View>
        )}
      </View>
    );
  }

  if (items.length === 0 && accounts.length === 0 && extraCount === 0) {
    const failed = feed.isError;
    return (
      <View style={[StyleSheet.absoluteFill, content, styles.empty]}>
        <View style={[styles.orb, { borderColor: colors.border }]}><Icon name="Search" size={26} color={dim} /></View>
        <Text style={[styles.emptyTitle, { color: fg }]}>
          {failed
            ? _copy("copy.96d7bff86b44", { defaultValue: "Search could not load" })
            : _copy("copy.ef557404f465", { defaultValue: "No results for “{{query}}”", query: q })}
        </Text>
        <Text style={[styles.emptyText, { color: dim }]}>
          {failed
            ? _copy("copy.481859b689b0", { defaultValue: "Check your connection and try again." })
            : tab === "home"
              ? _copy("copy.d7b559f2d8c6", { defaultValue: "Try other words, or change the filters." })
              : _copy("copy.35034aa59bd3", { defaultValue: "Nothing in {{feed}} matched. Try other words or search everything.", feed: { images: "Images", shorts: "Shorts", videos: "Videos", text: "Text", music: "Music", home: "Home" }[tab] })}
        </Text>
        {failed ? (
          <Pressable onPress={() => feed.refetch()} style={[styles.button, { borderColor: colors.border }]}>
            <Text style={[styles.buttonText, { color: fg }]}>{_copy("copy.d8b8392e2c54", { defaultValue: "Try again" })}</Text>
          </Pressable>
        ) : tab !== "home" ? (
          <Pressable onPress={onSearchEverything} style={[styles.button, { borderColor: colors.border }]}>
            <Icon name="Search" size={14} color={fg} />
            <Text style={[styles.buttonText, { color: fg }]}>{_copy("copy.415155739590", { defaultValue: "Search everything" })}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const meta = items.length > 0 ? (
    <View style={styles.statusRow}>
      {stale ? <ActivityIndicator size="small" color={spinColor} style={styles.spin} /> : null}
      <Text numberOfLines={1} style={[styles.status, { color: dim, flexShrink: 1 }]}>
        <Text style={{ color: fg, fontWeight: "700" }}>{_copy("copy.3f9b2c71d0a4", { defaultValue: "{{n}} results", n: totalLabel })}</Text>
        {" "}{_copy("copy.8c4e1a6b2f57", { defaultValue: "for “{{query}}”", query: q })}
      </Text>
    </View>
  ) : null;
  const sections = tab === "home" ? (
    <View>
      {accounts.length > 0 ? (
        <>
          <Text style={[styles.section, { color: dim }]}>{_copy("copy.7db20897053b", { defaultValue: "People" })}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.people}>
            {accounts.map((a) => {
              const avatar = getAvatarUrl(a.avatarImageUrl, 48);
              const open = () => { if (a.username) showUserProfile(a.username, { source: "search" } as any); };
              return (
                <Pressable key={a.address} onPress={open} onLongPress={() => holdPerson(a, open)} style={styles.person}>
                  <View style={[styles.avatar, { borderColor: colors.border }]}>
                    {avatar !== "default-avatar" ? <Image source={{ uri: avatar }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                  </View>
                  <Text numberOfLines={1} style={[styles.personName, { color: fg }]}>{personHandle(a, personName(a))}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}
      {items.length > 0 ? <Text style={[styles.section, { color: dim }]}>{_copy("copy.a80811cf6889", { defaultValue: "Posts" })}</Text> : null}
    </View>
  ) : extras && extraCount > 0 ? (
    <MusicSearchShelves stages={extras.stages} stations={extras.stations} showMusicTitle={items.length > 0} />
  ) : null;
  const header = <View>{sections}{meta}</View>;

  if (mosaic) {
    return (
      <FlatList
        key="mosaic"
        style={[StyleSheet.absoluteFill, { opacity: stale ? 0.6 : 1 }]}
        data={rows}
        keyExtractor={mosaicKey}
        contentContainerStyle={mosaicContent}
        ListHeaderComponent={header}
        renderItem={renderRow}
        onScrollBeginDrag={startReading}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReachedThreshold={PAGE_LEAD}
        onEndReached={onEnd}
      />
    );
  }

  return (
    <FlatList
      key={`${layout}-${cols}`}
      style={[StyleSheet.absoluteFill, { opacity: stale ? 0.6 : 1 }]}
      data={items}
      keyExtractor={tileKey}
      numColumns={cols}
      columnWrapperStyle={COLUMN_WRAPPER}
      contentContainerStyle={gridContent}
      ListHeaderComponent={header}
      renderItem={renderItem}
      onScrollBeginDrag={startReading}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onEndReachedThreshold={PAGE_LEAD}
      onEndReached={onEnd}
    />
  );
};

const styles = StyleSheet.create({
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 2, paddingBottom: 8 },
  spin: { transform: [{ scale: 0.7 }], width: 14, height: 14 },
  status: { fontSize: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  row: { flexDirection: "row", gap: GAP },
  rowFlip: { flexDirection: "row-reverse" },
  section: { fontSize: 12, fontWeight: "700", paddingHorizontal: 2, paddingTop: 4, paddingBottom: 8 },
  people: { gap: 12, paddingHorizontal: 2, paddingBottom: 10 },
  person: { width: 56, alignItems: "center", gap: 4 },
  avatar: { width: 48, height: 48, borderRadius: avatarRadius(48), overflow: "hidden", borderWidth: 1, backgroundColor: "rgba(255,255,255,0.08)" },
  personName: { fontSize: 11, width: 56, textAlign: "center" },
  square: { borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" },
  textTile: { flex: 1, padding: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)", borderRadius: 8 },
  textBody: { fontSize: 11, lineHeight: 14, marginTop: 2 },
  kind: { position: "absolute", left: 5, top: 5, width: 18, height: 18, borderRadius: 5, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  short: { borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)", justifyContent: "flex-end" },
  shortShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "45%" },
  shortBy: { color: "#FFFFFF", fontSize: 10, fontWeight: "600", paddingHorizontal: 6, paddingBottom: 6, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 3 },
  videoThumb: { borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" },
  duration: { position: "absolute", right: 4, bottom: 4, backgroundColor: "rgba(0,0,0,0.7)", color: "#FFFFFF", fontSize: 10, fontWeight: "600", paddingHorizontal: 4, borderRadius: 4, overflow: "hidden" },
  title: { fontSize: 12, fontWeight: "600", marginTop: 4 },
  by: { fontSize: 11 },
  audioCard: { borderRadius: 12, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.03)" },
  audioText: { paddingHorizontal: 8 },
  coverShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.25)" },
  wave: { position: "absolute", left: 8, right: 36, bottom: 9, height: 16, flexDirection: "row", alignItems: "flex-end", gap: 2 },
  waveBar: { flex: 1, borderRadius: 1, backgroundColor: "rgba(255,255,255,0.9)" },
  play: { position: "absolute", right: 7, bottom: 7, width: 24, height: 24, borderRadius: 12, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", paddingTop: 60, gap: 10 },
  orb: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  emptyText: { fontSize: 13, textAlign: "center", maxWidth: 280 },
  button: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, marginTop: 4 },
  buttonText: { fontSize: 13, fontWeight: "700" },
});

export default memo(FeedSearchResults);
