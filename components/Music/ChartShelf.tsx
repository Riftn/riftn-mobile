import { useAppTheme } from "../../context/ThemeContext";
import { PageTabs, ScenePane } from "../page/PageKit";
import { spaceMusicChart } from '../Home/spaceMusicArtists';
import SkeletonBlock from '../Feed/SkeletonBlock';
import { glowLine } from "../ui/glow";
/**
 * ChartShelf — one chart on the Music feed
 * ========================================
 * Port of web's `ChartDesk`: a title, its chart orders, the picked entry up
 * front (player, video, station or stage card) under a rank chip, and the
 * numbered list under it, which holds every entry and scrolls on its own with
 * no scrollbar. There is no "See all": the list is the whole chart.
 * Audio uploads, music videos, radio and stages all use it, so every shelf
 * on the Music feed reads the same way.
 *
 * @module components/Music/ChartShelf
 */

import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Image } from "expo-image";

import Icon, { type IconName } from "../ui/Icon";
import { FEED_SIDE } from "../Home/feedLayout";
import SectionHeader from "./SectionHeader";
import Avatar from "../common/Avatar";
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from "../../hooks/useSearchFieldMaterial";
import { PUT_AWAY } from "../../libs/put-away";
import ListFade, { fadeEdge } from "../ui/ListFade";
import LoadErrorState from "../ui/LoadErrorState";
import { CHIP_FADE, FadeEdgeRow } from "../ui/FadeEdgeRow";

export interface ChartShelfRow {
  id: string;
  artist?: string;
  title: string;
  subtitle?: string;
  /** Artwork beside the title; rows without one show only the number. */
  thumb?: string;
  /** A person's photo in place of artwork, with their initial when it is gone. */
  face?: { uri: string | null; fallbackUri: string | null; name?: string };
  /** Small text after the title, e.g. a duration. */
  trailing?: string;
}

/** The list scrolls inside this height instead of growing the page (web: 352px under 1100px). */
const LIST_HEIGHT = 352;
/** The last bit of the list fades, with the top of the next row still showing. */
const LIST_FADE = 28;
const LIST_EDGE = fadeEdge(LIST_FADE);
const BONES = [0, 1, 2, 3, 4];
const FULL_BONES = [0, 1, 2, 3, 4, 5, 6, 7, 8];
/** A full page draws this many rows with the page, and the rest a few at a time right after. */
const FIRST_ROWS = 12;
const MORE_ROWS = 20;

/** How many rows of a full page are drawn so far, so a chart of a hundred does not hold up the tap that opened it. */
function useRowsSoFar(full: boolean, total: number): number {
  const [count, setCount] = useState(FIRST_ROWS);
  useEffect(() => {
    if (!full || count >= total) return;
    const timer = setTimeout(() => setCount(count + MORE_ROWS), 60);
    return () => clearTimeout(timer);
  }, [full, count, total]);
  return full ? count : total;
}

/** A chart's orders in one row of words, the pick with a line under it. Radio's genres use it too. */
export function ChartOrders<S extends string>({ sorts, sort, onSort }: {
  sorts: { value: NoInfer<S>; label: string }[];
  sort: S;
  onSort: (sort: NoInfer<S>) => void;
}) {
  const { theme } = useAppTheme();
  return theme === "scroller" ? (
    <PageTabs
      size="sm"
      wrap
      tabs={sorts.map(option => ({ id: option.value, label: option.label }))}
      value={sort}
      onChange={onSort}
      style={styles.pills}
    />
  ) : (
    <FadeEdgeRow fadeWidth={CHIP_FADE} style={styles.chipsRow} contentContainerStyle={styles.chips}>
      {sorts.map(option => {
        const current = option.value === sort;
        return (
          <TouchableOpacity
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: current }}
            onPress={() => onSort(option.value)}
            style={[styles.chip, !current && styles.chipIdle]}
          >
            <Text style={styles.chipText}>{option.label}</Text>
            {/* "Beam", as on profile tabs: a short glowing line under the pick. */}
            {current && <View pointerEvents="none" style={[styles.beam, glowLine("#fff", 8)]} />}
          </TouchableOpacity>
        );
      })}
    </FadeEdgeRow>
  );
}

function ChartShelf<S extends string>({
  icon,
  title,
  sorts,
  sort,
  onSort,
  rows,
  loading,
  onRetry,
  emptyText,
  thumbs = "none",
  renderSelected,
  search = "",
  onSearchChange,
  moreRows,
  searchingMore = false,
  compact = false,
  minimise = false,
  full = false,
  onPick,
}: {
  icon: IconName;
  title: string;
  sorts: { value: NoInfer<S>; label: string }[];
  sort: S;
  onSort: (sort: NoInfer<S>) => void;
  rows: ChartShelfRow[];
  loading: boolean;
  /** Set when the chart failed to load: shown instead of the empty line. */
  onRetry?: () => unknown;
  emptyText: string;
  /** Artwork shape in the list: 16:9 posters, square logos, or none. */
  thumbs?: "none" | "wide" | "square";
  /** `next` moves the pick one down the chart, wrapping at the end. */
  renderSelected: (id: string, controls: { next: () => void; folded: boolean }) => React.ReactNode;
  /** The search text; the chart shows a search box when `onSearchChange` is set. */
  search?: string;
  onSearchChange?: (search: string) => void;
  /** Matches from the whole zone, listed after the chart's own matches. */
  moreRows?: ChartShelfRow[];
  searchingMore?: boolean;
  /** Songs start as a plain list; the player opens above it on a tap. */
  compact?: boolean;
  /** A Minimise button over the open player, for charts whose song moves to the corner player. */
  minimise?: boolean;
  /** The chart has the page to itself: its list is as long as it is, with no scroller inside. */
  full?: boolean;
  /** A row was tapped. On a full page the player opens at the top, which may be out of sight. */
  onPick?: () => void;
}) {
  const { t } = useTranslation();
  const { theme } = useAppTheme();
  const searchLabel = t("common.search", { defaultValue: "Search" });
  const searchField = useSearchFieldMaterial();
  const [searching, setSearching] = useState(!!search);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const listRef = useRef<ScrollView>(null);
  // Compact charts open the player on the first tap and keep it mounted
  // after it folds away: a playing song moves to the corner player.
  const [opened, setOpened] = useState(!compact);
  const [everOpened, setEverOpened] = useState(!compact);
  const query = search.trim().toLocaleLowerCase();
  const matches = query
    ? rows.filter(row => `${row.title} ${row.subtitle ?? ""}`.toLocaleLowerCase().includes(query))
    : rows;
  // Keep rows in score order for rank labels, and unranked search hits last.
  const chartMatches = spaceMusicChart(matches, sort);
  const shown = new Set(chartMatches.map(row => row.id));
  const listRows = query && moreRows?.length
    ? [...chartMatches, ...moreRows.filter(row => !shown.has(row.id) && (shown.add(row.id), true))]
    : chartMatches;
  const selected = listRows.find(row => row.id === selectedId) || listRows[0];
  const selectedIndex = selected ? listRows.indexOf(selected) : -1;
  const chartRank = (row: ChartShelfRow) => rows.indexOf(row);
  const rowsSoFar = useRowsSoFar(full, listRows.length);
  const pick = (id: string) => {
    onPick?.();
    if (!compact) { setSelectedId(id); return; }
    if (opened && id === selected?.id) { setOpened(false); return; }
    setSelectedId(id);
    setOpened(true);
    setEverOpened(true);
  };
  const next = () => {
    if (listRows.length > 1) setSelectedId(listRows[(selectedIndex + 1) % listRows.length].id);
  };

  // The player's picture where it opens by itself, then the list's own rows.
  const skeleton = (
    <View style={styles.body}>
      {!compact && <SkeletonBlock style={styles.skeletonMedia} />}
      <View style={!full && styles.list}>
        {(full ? FULL_BONES : BONES).map(i => (
          <View key={i} style={styles.row}>
            <SkeletonBlock style={styles.skeletonRank} />
            {thumbs !== "none" && <SkeletonBlock style={[styles.thumb, thumbs === "square" && styles.thumbSquare]} />}
            <View style={styles.rowText}>
              <SkeletonBlock style={[styles.skeletonLine, { width: i % 2 ? "55%" : "75%" }]} />
              <SkeletonBlock style={styles.skeletonLineShort} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );

  // A new order starts at its number one, scrolled back to the top.
  useEffect(() => {
    setSelectedId(null);
    listRef.current?.scrollTo({ y: 0, animated: false });
  }, [sort]);

  const chips = <ChartOrders sorts={sorts} sort={sort} onSort={onSort} />;
  const toggleSearch = onSearchChange ? () => { setSearching(!searching); onSearchChange(""); } : undefined;
  // On a tab of its own the tab already names the chart: the search goes to the end of the orders.
  const named = !full || theme === "scroller" || theme === "immersive";

  const rowsDrawn = (rowsSoFar < listRows.length ? listRows.slice(0, rowsSoFar) : listRows).map(row => {
    const current = (!compact || opened) && row.id === selected?.id;
    const index = chartRank(row);
    return (
      <TouchableOpacity
        key={row.id}
        accessibilityRole="button"
        accessibilityState={compact ? { expanded: current } : { selected: current }}
        onPress={() => pick(row.id)}
        style={styles.row}
      >
        {/* On a child view: a neutral fill on the button itself would be
            repainted as the theme's control material (libs/jsx/controls). */}
        {current && <View pointerEvents="none" style={styles.rowActive} />}
        <Text style={styles.rank}>{index >= 0 ? String(index + 1).padStart(2, "0") : "–"}</Text>
        {thumbs !== "none" && <RowArt row={row} square={thumbs === "square"} />}
        <View style={styles.rowText}>
          <Text numberOfLines={1} style={styles.rowTitle}>{row.title}</Text>
          {!!row.subtitle && <Text numberOfLines={1} style={styles.rowSubtitle}>{row.subtitle}</Text>}
        </View>
        {!!row.trailing && <Text style={styles.trailing}>{row.trailing}</Text>}
        <Icon name="Play" size={16} color="#fff" />
      </TouchableOpacity>
    );
  });

  return (
    <ScenePane style={styles.section} openStyle={styles.open}>
      {named ? <SectionHeader icon={icon} title={title} onSearch={toggleSearch} /> : (
        <View style={styles.ordersRow}>
          <View style={styles.orders}>{chips}</View>
          {toggleSearch && (
            <TouchableOpacity onPress={toggleSearch} hitSlop={12} style={styles.ordersSearch}
              accessibilityRole="button" accessibilityLabel={`${searchLabel}: ${title}`} accessibilityState={{ expanded: searching }}>
              <Icon name="Search" size={18} color="rgba(255,255,255,0.7)" />
            </TouchableOpacity>
          )}
        </View>
      )}
      {onSearchChange && searching && (
        <View style={[styles.search, searchField.surface]}>
          <TextInput
            autoFocus
            value={search}
            onChangeText={onSearchChange}
            onFocus={searchField.onFocus}
            onBlur={searchField.onBlur}
            placeholder={theme === "immersive" ? `${searchLabel} · ${title}` : searchLabel}
            placeholderTextColor="rgba(255,255,255,.5)"
            accessibilityLabel={`${t("common.search", { defaultValue: "Search" })}: ${title}`}
            style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchingMore && <ActivityIndicator size="small" color="rgba(255,255,255,.6)" />}
          {!!search && !searchingMore && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch", { defaultValue: "Clear search" })} onPress={() => onSearchChange("")} hitSlop={10}>
              <Icon name="X" size={16} color="rgba(255,255,255,.6)" />
            </TouchableOpacity>
          )}
        </View>
      )}
      {named && chips}
      {loading ? (
        skeleton
      ) : onRetry && !selected && !query ? (
        <LoadErrorState compact onRetry={onRetry} />
      ) : !selected ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {query
              ? searchingMore ? t("explorePage.searching", { defaultValue: "Searching…" }) : t("explorePage.noResults", { defaultValue: "No results found" })
              : emptyText}
          </Text>
        </View>
      ) : (
        <View style={styles.body}>
          {everOpened && (
            <View collapsable={false} style={!opened && PUT_AWAY}>
              {minimise && (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => setOpened(false)}
                  hitSlop={4}
                  style={styles.minimise}
                >
                  <Icon name="ChevronDown" size={16} color="#fff" />
                  <Text style={styles.minimiseText}>{t("liveViewer.minimise", { defaultValue: "Minimise" })}</Text>
                </TouchableOpacity>
              )}
              {renderSelected(selected.id, { next, folded: !opened })}
            </View>
          )}
          {full ? <View>{rowsDrawn}</View> : (
            <ListFade size={LIST_FADE} style={styles.list}>
              <ScrollView ref={listRef} nestedScrollEnabled fadingEdgeLength={LIST_EDGE} showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
                {rowsDrawn}
              </ScrollView>
            </ListFade>
          )}
        </View>
      )}
    </ScenePane>
  );
}

export default ChartShelf;

/** A row's picture. A link that no longer opens left an empty square: whose it is stands there instead. */
function RowArt({ row, square }: { row: ChartShelfRow; square: boolean }) {
  const [failed, setFailed] = useState<string>();
  const thumb = row.thumb !== failed ? row.thumb : undefined;
  if (!thumb && row.face) return <Avatar {...row.face} size={square ? 44 : 36} radius={8} />;
  return (
    <View style={[styles.thumb, square && styles.thumbSquare]}>
      {thumb
        ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setFailed(thumb)} />
        : <Icon name="Play" size={16} color="#fff" />}
    </View>
  );
}

// Web's `[data-listening-desk]` rules (audio-studio.css) at phone width.
const styles = StyleSheet.create({
  minimise: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end", gap: 4, minHeight: 36, marginBottom: 4, paddingHorizontal: 10, opacity: 0.8 },
  minimiseText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  // `space-y-7` between charts.
  section: { marginBottom: 28 },
  // Without glass the words start 16 in, like every other page.
  open: { paddingHorizontal: 16 - FEED_SIDE },
  // shadcn Input: h-10, rounded-md, pl-3, text-base, mb-3.
  search: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: FEED_SIDE, marginBottom: 12, paddingHorizontal: 12, height: 40, borderRadius: 6 },
  searchInput: { flex: 1, color: "#fff", fontSize: 16, padding: 0 },
  // `[data-audio-chart-sort]`: wraps, gap 2, margin -4 0 14 -10.
  chipsRow: { flexGrow: 0, marginTop: -4, marginBottom: 14 },
  chips: { gap: 2, paddingLeft: FEED_SIDE - 10, paddingRight: FEED_SIDE },
  ordersRow: { flexDirection: "row", alignItems: "center" },
  orders: { flex: 1, minWidth: 0 },
  ordersSearch: { paddingLeft: 12, paddingRight: FEED_SIDE, marginTop: -18 },
  pills: { gap: 8, marginBottom: 8, paddingHorizontal: FEED_SIDE },
  chip: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 11 },
  chipIdle: { opacity: 0.6 },
  chipText: { color: "#fff", fontSize: 13, lineHeight: 19, fontWeight: "600" },
  beam: { position: "absolute", bottom: 2, left: "30%", right: "30%", height: 2, borderRadius: 2 },
  body: { paddingHorizontal: FEED_SIDE, gap: 12 },
  empty: { paddingHorizontal: FEED_SIDE, paddingVertical: 24, alignItems: "center" },
  emptyText: { color: "rgba(255,255,255,0.6)", fontSize: 14 },
  skeletonMedia: { width: "100%", aspectRatio: 16 / 9, borderRadius: 12 },
  skeletonRank: { width: 16, height: 12, marginRight: 6, borderRadius: 4 },
  skeletonLine: { height: 13, marginVertical: 4, borderRadius: 4 },
  skeletonLineShort: { height: 11, width: "35%", marginVertical: 3, borderRadius: 4 },
  list: { height: LIST_HEIGHT },
  listContent: { paddingBottom: 40 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,.06)",
  },
  rowActive: { ...StyleSheet.absoluteFillObject, left: -8, right: -8, borderRadius: 10, backgroundColor: "rgba(255,255,255,.06)" },
  rank: { color: "#fff", opacity: 0.72, fontSize: 13, lineHeight: 19.5, fontWeight: "700", width: 22, fontVariant: ["tabular-nums"] },
  thumb: {
    width: 64,
    aspectRatio: 16 / 9,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbSquare: { width: 44, aspectRatio: 1 },
  rowText: { flex: 1, gap: 4, minWidth: 0 },
  rowTitle: { color: "#fff", fontSize: 14, lineHeight: 21, fontWeight: "600" },
  rowSubtitle: { color: "#fff", opacity: 0.72, fontSize: 12, lineHeight: 18 },
  trailing: { color: "#fff", opacity: 0.72, fontSize: 12, lineHeight: 18, fontVariant: ["tabular-nums"] },
});
