/**
 * Explore's clean list
 * ====================
 * What Explore shows under the search pill before anyone types. Twin of
 * web's ExplorePhoneHome: no bentos, one gutter, titled sections split by a
 * hairline, each with a quiet "See all".
 *
 *   Recent searches   (only when there are some)
 *   Trending          top hashtags, numbered, 5 then See all
 *   Live now          who is broadcasting (only when someone is)
 *   Top tokens        most searched tickers, two columns
 *   Follow suggestions / New members   one line per person with Follow
 *
 * The category words sit above this in SearchScreen, and the week's trending
 * posts follow below it.
 */
import { LiveDot } from "../common/LiveDot";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { useAppTheme } from "../../context/ThemeContext";
import React, { memo, useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ScenePane, useFlatPage } from "../page/PageKit";
import { TopicWord } from "./TopicWord";
import { useQuery } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { ExploreSection, EXPLORE_GUTTER, exploreRowStyles as row } from "./ExploreSection";
import TickerLogo from "./TickerLogo";
import { isDhbSymbol } from "../../libs/dhb-symbols";
import { useTrendingCategories } from "../../hooks/useTrendingCategories";
import { supabase } from "../../services/supabase";
import { useLiveNowItems, LiveFace } from "../Home/LiveNowBar";
import SuggestedAccountsSection from "../Home/SuggestedAccountsSection";
import NewMembersRail from "../common/NewMembersRail";
import ExploreRadioShows from "./ExploreRadioShows";
import SkeletonBlock from "../Feed/SkeletonBlock";
import { useRouteBusy } from "../../context/RouteBusyContext";
import { useRtlRows, onwardChevron } from "../../libs/rtl-rows";

const TOPICS_COLLAPSED = 5;
const TOPICS_EXPANDED = 10;
const TOKENS_COLLAPSED = 6;
const TOKENS_EXPANDED = 10;
const RECENT_COLLAPSED = 4;
const LIVE_COLLAPSED = 3;

/** Most searched tickers, the same table web's Top tokens reads. */
function useTopTickers() {
  return useQuery({
    queryKey: ["explore-top-tickers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ticker_searches")
        .select("symbol, search_count")
        .order("search_count", { ascending: false })
        .limit(TOKENS_EXPANDED);
      if (error || !data) return [] as { symbol: string; search_count: number }[];
      // Searches for the old name count under RIFT, so it is listed once.
      const seen = new Set<string>();
      return (data as { symbol: string; search_count: number }[])
        .map((row) => (isDhbSymbol(row.symbol) ? { ...row, symbol: "RIFT" } : row))
        .filter((row) => !seen.has(row.symbol) && !!seen.add(row.symbol));
    },
    staleTime: 120_000,
  });
}

type CategoryWordItem = { id: string | null; name: string };

const CategoryWord = memo(function CategoryWord({ id, name, active, onChange }: {
  id: string | null;
  name: string;
  active: boolean;
  onChange: (category: string | null) => void;
}) {
  const { theme, skin } = useAppTheme();
  const scroller = theme === "scroller" && skin;
  // Written dark: Scroller Light's colour pass turns these to ink on white.
  const ink = "#FFFFFF";
  // Scroller: 34pt pills, the open one filled, over the wall of posts.
  if (scroller) {
    return (
      <Pressable onPress={() => onChange(id)} hitSlop={PILL_HIT_SLOP} accessibilityRole="tab" accessibilityState={{ selected: active }}
        style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
        <View style={[styles.pill, active && { backgroundColor: scroller.centre.backgroundColor }]}>
          <Text style={[styles.pillText, { color: active ? scroller.centreIcon : ink }]}>
            {id === null ? name : <TopicWord name={name} />}
          </Text>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => onChange(id)} style={styles.word} hitSlop={WORD_HIT_SLOP} accessibilityRole="tab" accessibilityState={{ selected: active }}>
      <Text
        className={active ? "text-white" : "text-theme-neutrals-500"}
        style={active ? styles.wordTextOn : styles.wordText}
      >
        {id === null ? name : <TopicWord name={name} />}
      </Text>
      {active ? <View className="bg-white" style={styles.underline} /> : null}
    </Pressable>
  );
});

const categoryWordKey = (item: CategoryWordItem) => item.id ?? "for-you";
// The words are 36pt tall and 20pt apart: reach a little past the text
// without two neighbours overlapping.
const PILL_HIT_SLOP = { top: 5, bottom: 5 } as const;
const WORD_HIT_SLOP = { top: 4, bottom: 4, left: 8, right: 8 } as const;

/**
 * Category words under the pill. Null is "For you" (no category).
 *
 * There are hundreds of categories and a phone shows about five, so the row
 * draws only the ones near the screen. Drawn all at once, every open of
 * Explore and every redraw of the page built each of them again.
 */
export const ExploreCategoryWords = memo(function ExploreCategoryWords({
  categories,
  value,
  onChange,
}: {
  categories: string[];
  value: string | null;
  onChange: (category: string | null) => void;
}) {
  const { t } = useTranslation();
  const pills = useAppTheme().theme === "scroller";
  const flat = useFlatPage();
  const forYou = pills ? t("explore.all") : t("filters.forYou", { defaultValue: "For You" });
  const items = useMemo<CategoryWordItem[]>(
    () => [{ id: null, name: forYou }, ...categories.map((c) => ({ id: c, name: c }))],
    [categories, forYou],
  );
  const renderItem = useCallback(
    ({ item }: { item: CategoryWordItem }) => (
      <CategoryWord id={item.id} name={item.name} active={value === item.id} onChange={onChange} />
    ),
    [value, onChange],
  );
  return (
    <ScenePane pinned style={styles.wordsWrap}>
      <FlatList
        horizontal
        data={items}
        keyExtractor={categoryWordKey}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={pills ? styles.pills : [styles.words, !flat && styles.wordsOnGlass]}
        initialNumToRender={10}
        maxToRenderPerBatch={12}
        windowSize={5}
      />
      {pills || !flat ? null : <View className="bg-theme-neutrals-800" style={styles.wordsHairline} />}
    </ScenePane>
  );
});

function ExploreCleanList({
  recentSearches,
  onSearch,
  onRemoveSearch,
  onClearSearches,
  onTopic,
  onNewMembersLayout,
}: {
  recentSearches: string[];
  onSearch: (term: string) => void;
  onRemoveSearch: (term: string) => void;
  onClearSearches: () => void;
  onTopic: (name: string) => void;
  /** Where New members landed, for the Live Stats deep link to scroll to it. */
  onNewMembersLayout?: (layout: { y: number; height: number }) => void;
}) {
  const { t } = useTranslation();
  const [recentOpen, setRecentOpen] = useState(false);
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [tokensOpen, setTokensOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);

  // This week's tags; the all-time list stands in while the week is thin.
  const { data: weekTopics = [], isLoading: weekLoading } = useTrendingCategories("1w");
  const { data: allTopics = [], isLoading: allLoading } = useTrendingCategories("all");
  const weekly = weekTopics.length >= TOPICS_COLLAPSED;
  const topics = weekly ? weekTopics : allTopics;
  const { data: tickers = [], isLoading: tickersLoading } = useTopTickers();
  // Each of these is a section of its own, stacked above the posts. Explore's
  // opening placeholder stays up until they are in, so none drops in later
  // and pushes the page down.
  useRouteBusy(weekLoading || allLoading || tickersLoading);
  const { items: live, open: openLive } = useLiveNowItems();

  // Trending rows read right to left in Arabic, under a right-hand heading.
  const rtl = useRtlRows();
  const seeAll = t("stages.seeAll", { defaultValue: "See all" });
  const showLess = t("copy.94ea9b1d33a0", { defaultValue: "Show less" });
  let first = true;
  const isFirst = () => {
    const was = first;
    first = false;
    return was;
  };

  const shownRecent = recentOpen ? recentSearches : recentSearches.slice(0, RECENT_COLLAPSED);
  const hiddenRecent = Math.max(0, recentSearches.length - RECENT_COLLAPSED);
  const shownTopics = topics.slice(0, topicsOpen ? TOPICS_EXPANDED : TOPICS_COLLAPSED);
  const shownTokens = tickers.slice(0, tokensOpen ? TOKENS_EXPANDED : TOKENS_COLLAPSED);
  const shownLive = liveOpen ? live : live.slice(0, LIVE_COLLAPSED);

  return (
    <View>
      {recentSearches.length > 0 && (
        <ExploreSection
          first={isFirst()}
          icon="search"
          title={t("bookmarks.recent", { defaultValue: "Recent" })}
          action={t("explorePage.clearAll", { defaultValue: "Clear all" })}
          onAction={onClearSearches}
          chevron={false}
        >
          {shownRecent.map((term) => (
            <View key={term} style={styles.recentRow}>
              <Pressable onPress={() => onSearch(term)} style={[row.flex, styles.recentHit]}>
                <Icon name="Search" size={16} color="#71717A" />
                <Text className="text-white" style={[row.flex, styles.recentText]} numberOfLines={1}>{term}</Text>
              </Pressable>
              <Pressable
                onPress={() => onRemoveSearch(term)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t("search.removeFromHistory", { query: term, defaultValue: "Remove {{query}}" })}
              >
                <Icon name="X" size={14} color="#71717A" />
              </Pressable>
            </View>
          ))}
          {hiddenRecent ? (
            <Pressable onPress={() => setRecentOpen((v) => !v)} style={styles.more}>
              <Text className="text-theme-neutrals-400" style={styles.moreText}>
                {recentOpen ? showLess : t("features.topBuilders.showMore", { defaultValue: "Show {{n}} more", n: hiddenRecent })}
              </Text>
            </Pressable>
          ) : null}
        </ExploreSection>
      )}

      {/* First visit, nothing saved yet: the section is there from the start
          with empty rows the size of the real ones, so the sections under it
          are not pushed down when the list arrives. The same key as the real
          section: its heading stays, and only the rows change. */}
      {topics.length === 0 && (weekLoading || allLoading) && (
        <ExploreSection key="trending" first={isFirst()} icon="stats" title={t("explorePage.trending", { defaultValue: "Trending" })}>
          {Array.from({ length: TOPICS_COLLAPSED }, (_, i) => (
            <View key={i} style={row.row} accessible={false}>
              <Text style={row.rank}> </Text>
              <View style={row.flex}>
                <Text style={row.name} numberOfLines={1}> </Text>
                <Text style={row.sub} numberOfLines={1}> </Text>
                <View style={styles.seatBars} pointerEvents="none">
                  <SkeletonBlock style={{ width: "46%", height: 12 }} />
                  <SkeletonBlock style={{ width: "28%", height: 9 }} />
                </View>
              </View>
            </View>
          ))}
        </ExploreSection>
      )}

      {topics.length > 0 && (
        <ExploreSection
          key="trending"
          first={isFirst()}
          icon="stats"
          title={t("explorePage.trending", { defaultValue: "Trending" })}
          action={topics.length > TOPICS_COLLAPSED ? (topicsOpen ? showLess : seeAll) : undefined}
          onAction={() => setTopicsOpen((v) => !v)}
          chevron={!topicsOpen}
        >
          {shownTopics.map((topic, i) => (
            <Pressable key={topic.name} onPress={() => onTopic(topic.name)} style={[row.row, rtl && styles.reverse]}>
              <Text className="text-theme-neutrals-500" style={[row.rank, rtl && styles.end]}>{i + 1}</Text>
              <View style={row.flex}>
                <Text className="text-white" style={[row.name, rtl && styles.end]} numberOfLines={1}>
                  #{topic.name.charAt(0).toUpperCase() + topic.name.slice(1)}
                </Text>
                {/* A paid spot says so; the count stays the real one. */}
                <Text className="text-theme-neutrals-500" style={[row.sub, rtl && styles.end]} numberOfLines={1}>
                  {topic.boosted ? `${t("work.boosted", { defaultValue: "Boosted" })} · ` : ""}
                  {t("explore.postCount", { defaultValue: "{{count}} posts", count: Number(topic.post_count) || 0 })}
                </Text>
              </View>
              <Icon name={onwardChevron(rtl)} size={16} color="#52525B" />
            </Pressable>
          ))}
        </ExploreSection>
      )}

      {live.length > 0 && (
        <ExploreSection
          first={isFirst()}
          icon="live"
          title={t("stages.liveNow", { defaultValue: "Live now" })}
          action={live.length > LIVE_COLLAPSED ? (liveOpen ? showLess : seeAll) : undefined}
          onAction={() => setLiveOpen((v) => !v)}
          chevron={!liveOpen}
        >
          {shownLive.map((item) => (
            <Pressable key={`${item.kind}-${item.id}`} onPress={() => void openLive(item)} style={row.row}>
              <LiveFace item={item} size={40} />
              <View style={row.flex}>
                <Text className="text-white" style={row.name} numberOfLines={1}>
                  {item.username ? `@${item.username}` : item.title}
                </Text>
                <Text className="text-theme-neutrals-500" style={row.sub} numberOfLines={1}>{item.title}</Text>
              </View>
              <KeepDarkScope>
                <View style={styles.livePill}>
                  <LiveDot size={5} />
                  <Text style={styles.livePillText}>{t("stages.live", { defaultValue: "LIVE" })}</Text>
                </View>
              </KeepDarkScope>
            </Pressable>
          ))}
        </ExploreSection>
      )}

      <ExploreRadioShows first={isFirst()} />

      {tickers.length === 0 && tickersLoading && (
        <ExploreSection key="tokens" first={isFirst()} icon="buy" title={t("copy.a039dfb9628b", { defaultValue: "Tokens" })}>
          <View style={styles.tokenGrid}>
            {Array.from({ length: TOKENS_COLLAPSED }, (_, i) => (
              <View key={i} style={styles.token} accessible={false}>
                <Text style={styles.tokenRank}> </Text>
                <SkeletonBlock style={{ width: 22, height: 22, borderRadius: 11 }} />
                <View style={row.flex}>
                  <Text style={row.name} numberOfLines={1}> </Text>
                  <View style={styles.seatBars} pointerEvents="none">
                    <SkeletonBlock style={{ width: "62%", height: 12 }} />
                  </View>
                </View>
              </View>
            ))}
          </View>
        </ExploreSection>
      )}

      {tickers.length > 0 && (
        <ExploreSection
          key="tokens"
          first={isFirst()}
          icon="buy"
          title={t("copy.a039dfb9628b", { defaultValue: "Tokens" })}
          action={tickers.length > TOKENS_COLLAPSED ? (tokensOpen ? showLess : seeAll) : undefined}
          onAction={() => setTokensOpen((v) => !v)}
          chevron={!tokensOpen}
        >
          <View style={styles.tokenGrid}>
            {shownTokens.map(({ symbol }, i) => {
              return (
                <Pressable key={symbol} onPress={() => onSearch(`$${symbol}`)} style={styles.token}>
                  <Text className="text-theme-neutrals-500" style={styles.tokenRank}>{i + 1}</Text>
                  <TickerLogo symbol={symbol} size={22} />
                  <Text className="text-white" style={[row.name, row.flex]} numberOfLines={1}>${symbol}</Text>
                </Pressable>
              );
            })}
          </View>
        </ExploreSection>
      )}

      <SuggestedAccountsSection surface="explore" layout="rows" />
      <View onLayout={(e) => onNewMembersLayout?.(e.nativeEvent.layout)}>
        <NewMembersRail layout="rows" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wordsWrap: { marginHorizontal: EXPLORE_GUTTER },
  pills: { paddingHorizontal: 8, paddingTop: 4, paddingBottom: 12, gap: 6 },
  pill: { height: 34, paddingHorizontal: 13, borderRadius: 8, justifyContent: "center" },
  pillText: { fontSize: 14, fontWeight: "600" },
  words: { gap: 20, paddingRight: 8 },
  wordsOnGlass: { paddingHorizontal: 12 },
  word: { paddingTop: 6, paddingBottom: 10 },
  wordText: { fontSize: 15, fontWeight: "500" },
  wordTextOn: { fontSize: 15, fontWeight: "600" },
  underline: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, borderRadius: 2, zIndex: 1 },
  wordsHairline: { height: StyleSheet.hairlineWidth },
  recentRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  recentHit: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  recentText: { fontSize: 15 },
  more: { paddingVertical: 6 },
  moreText: { fontSize: 13, fontWeight: "500" },
  livePill: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,0,0,0.8)", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  livePillText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
  tokenGrid: { flexDirection: "row", flexWrap: "wrap", columnGap: 16 },
  token: { width: "47%", flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  tokenRank: { width: 16, fontSize: 12, fontWeight: "600" },
  reverse: { flexDirection: "row-reverse" },
  end: { textAlign: "right" },
  seatBars: { ...StyleSheet.absoluteFillObject, justifyContent: "center", gap: 7 },
});

export default memo(ExploreCleanList);
