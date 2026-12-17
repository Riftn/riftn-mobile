import { TopicWord, topicLabels } from "../Search/TopicWord";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { useSearchFieldMaterial } from '../../hooks/useSearchFieldMaterial';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useTranslation } from "react-i18next";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import Icon from "../ui/Icon";
import ChromeSurface from "../ui/ChromeSurface";
import { useAppTheme } from "../../context/ThemeContext";
import { LIGHT_PAGE_FILL } from "../../theme/colors";
import { DIGITAL_PURCHASES_ENABLED, IS_APP_STORE_BUILD } from "../../config/storefront";
import { menuEnter, menuExit } from './feedDrawerMotion';
import { useUser } from "../../context/AuthContext";
import { setFeedViewMode, useFeedViewMode, type FeedViewMode, type FeedViewTab } from "../../libs/feedViewMode";
import {
  resolveEdgeFadeMask,
  resolveEdgeFadeSides,
  type EdgeFadeSides,
} from "../../libs/edgeFadeMask";

/**
 * "following" is not an API sort: it is Latest narrowed to the people the
 * viewer follows (sortBy=createdAt + followingOnly=true). Only the home feed
 * offers it — see `showFollowingSort`.
 */
export type SortOption = "score" | "random" | "createdAt" | "views" | "likes" | "comments" | "tips" | "following";
export type DateRangeOption = "" | "day" | "week" | "month" | "year";
/** "pulse" / "motion" / "echo" / "moderate" are the named Home filters (libs/feed-presets NAMED_FEEDS). */
export type PostTypeOption = "all" | "video" | "feed-images" | "feed-audio" | "article" | "feed-simple" | "short" | "live" | "pulse" | "motion" | "echo" | "moderate";
export type ContentAccessOption = "ppv" | "bounty" | "locked";

export interface FeedFilters {
  sortBy: SortOption;
  dateRange: DateRangeOption;
  postType: PostTypeOption;
  contentAccess: ContentAccessOption[];
}

interface FeedFilterPanelProps {
  visible: boolean;
  filters: FeedFilters;
  onFiltersChange: (filters: FeedFilters) => void;
  categories?: string[];
  selectedCategory?: string;
  onCategoryPress?: (category: string) => void;
  onResetFilters?: () => void;
  /** Hide the "Post Type" filter section, for contexts where it's already fixed/redundant. */
  hidePostType?: boolean;
  /** Home: show the View row (Posts / List / Grid) under Post type. */
  viewModeTab?: FeedViewTab;
  /** Hide the "Content Access" filter section, for contexts where it's already fixed/redundant. */
  hideContentAccess?: boolean;
  /**
   * Hide the "Sort" section, for a surface that already carries its own sort
   * control — the profile toolbar does, with an ascending option this row
   * cannot express. `filters.sortBy` is then never read or written.
   */
  hideSort?: boolean;
  /**
   * Offer the "Following" sort chip. Only a surface that maps it onto
   * `followingOnly` (the home feed) should turn this on; anywhere else the
   * chip would pass "following" straight through as an API sort.
   */
  showFollowingSort?: boolean;
  /** Panel height. The default fits every section; a trimmed panel wants less. */
  maxHeight?: number;
  /**
   * Let the panel scroll its own content. Turn this off when the panel sits
   * inside another vertical scroller (the profile renders it in a list header):
   * a nested ScrollView captures the drag and refuses to pass it on, so the
   * list underneath stops scrolling wherever the panel covers it. With it off,
   * `maxHeight` has to be tall enough for every row on show.
   */
  innerScrollEnabled?: boolean;
  /** Removes the card shell when a parent drawer already provides the surface. */
  embedded?: boolean;
  /** Override inactive controls for surfaces that need full contrast. */
  inactiveTextColor?: string;
  /** Homepage System drawer: measured nav height hidden behind the pill. */
  navOverlap?: number;
  chipRadius?: number;
  /** Rendered above Sort: Home's "My presets" row. */
  topSlot?: React.ReactNode;
}


export const FEED_FILTER_MAX_HEIGHT = 440;
const PILL_BORDER_RADIUS = 15;

interface GlassPillProps {
  label: React.ReactNode;
  selected: boolean;
  onPress: () => void;
  inactiveTextColor?: string;
  radius?: number;
}

const GlassPill: React.FC<GlassPillProps> = memo(({ label, selected, onPress, inactiveTextColor = "#a1a1aa", radius = PILL_BORDER_RADIUS }) => {
  const { skin } = useAppTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      activeOpacity={0.7}
      style={[
        pillStyles.base,
        { borderRadius: radius },
        selected ? pillStyles.active : pillStyles.inactive,
      ]}
    >
      {selected && <ChromeSurface tinted radius={radius} />}
      <Text
        style={[
          pillStyles.text,
          selected ? pillStyles.textActive : { color: inactiveTextColor },
          selected && skin ? { color: skin.centreIcon } : null,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
});

const pillStyles = StyleSheet.create({
  base: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: PILL_BORDER_RADIUS,
    marginRight: 6,
    overflow: "hidden",
  },
  // Web paints no background on either state: the active pill's glass comes
  // entirely from ChromeSurface, and an inactive one is bare text.
  active: {
    backgroundColor: "transparent",
  },
  inactive: {
    backgroundColor: "transparent",
  },
  text: {
    fontSize: 12,
    fontWeight: "500",
  },
  textActive: {
    color: "#ffffff",
  },
});

/**
 * A horizontal pill row whose overflowing edges dissolve the pills themselves.
 *
 * Every row used to be covered by a `transparent → #000000` gradient over its
 * right 24px. A painted strip has to match the surface underneath it: this
 * panel is #09090b, so the strip read as a black box rather than a fade, it sat
 * over rows that don't overflow at all, and it would be an outright black bar
 * on any lighter theme. Masking the row has no colour of its own, so it blends
 * on any background.
 *
 * Only a side that actually has pills hidden past it is faded — a row that
 * fits, or one scrolled to its end, is never clipped.
 */
const FadeEdgeRow: React.FC<{ children: React.ReactNode }> = memo(({ children }) => {
  const metrics = useRef({ contentWidth: 0, offset: 0 });
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [sides, setSides] = useState<EdgeFadeSides>({ start: false, end: false });

  const sync = useCallback((width: number) => {
    const next = resolveEdgeFadeSides({ ...metrics.current, layoutWidth: width });
    setSides((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    setLayoutWidth((prev) => (prev === width ? prev : width));
    sync(width);
  }, [sync]);

  const handleContentSizeChange = useCallback((contentWidth: number) => {
    metrics.current.contentWidth = contentWidth;
    sync(layoutWidth);
  }, [sync, layoutWidth]);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    metrics.current = { contentWidth: contentSize.width, offset: contentOffset.x };
    sync(layoutMeasurement.width);
  }, [sync]);

  const mask = useMemo(() => resolveEdgeFadeMask(sides, layoutWidth), [sides, layoutWidth]);

  const row = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={mask ? undefined : sectionStyles.bleed}
      contentContainerStyle={sectionStyles.rowContent}
      onLayout={handleLayout}
      onContentSizeChange={handleContentSizeChange}
      onScroll={handleScroll}
      scrollEventThrottle={32}
    >
      {children}
    </ScrollView>
  );

  if (!mask) return row;

  return (
    <MaskedView
      style={sectionStyles.bleed}
      maskElement={
        <LinearGradient
          colors={mask.colors as [string, string, ...string[]]}
          locations={mask.locations as [number, number, ...number[]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      }
    >
      {row}
    </MaskedView>
  );
});

interface GlassFilterRowProps {
  title: string;
  children: React.ReactNode;
}

const GlassFilterRow: React.FC<GlassFilterRowProps> = memo(({ title, children }) => (
  <View style={sectionStyles.section}>
    <Text style={sectionStyles.label}>{title}</Text>
    <FadeEdgeRow>{children}</FadeEdgeRow>
  </View>
));

/** View: Focused (default) / Wide / Grid for Home, under Post type, kept per account (libs/feedViewMode). */
const FeedViewFilterRow = memo(function FeedViewFilterRow({ tab, chipRadius, inactiveTextColor }: {
  tab: FeedViewTab;
  chipRadius?: number;
  inactiveTextColor?: string;
}) {
  const { t } = useTranslation();
  const mode = useFeedViewMode(tab);
  const user = useUser() as any;
  const wallet = ((user?.walletAddress || user?.address || "") as string).toLowerCase() || null;
  const options: { id: FeedViewMode; label: string }[] = [
    { id: "posts", label: t("feedView.posts", "Focused") },
    { id: "list", label: t("feedView.list", "Wide") },
    { id: "grid", label: t("feedView.grid", "Grid") },
  ];
  return (
    <GlassFilterRow title={t("feedView.label", "View").toUpperCase()}>
      {options.map((option) => (
        <GlassPill
          radius={chipRadius}
          inactiveTextColor={inactiveTextColor}
          key={option.id}
          label={option.label}
          selected={mode === option.id}
          onPress={() => { void setFeedViewMode(tab, option.id, wallet); }}
        />
      ))}
    </GlassFilterRow>
  );
});

const sectionStyles = StyleSheet.create({
  section: {
    marginBottom: 16,
    gap: 8,
  },
  label: {
    fontSize: 11,
    color: "#808089",
    textTransform: "uppercase",
    letterSpacing: 1.5,
    fontWeight: "600",
  },
  // The row bleeds through the panel padding to the card edge, so pills scroll
  // out under the card border rather than stopping 12pt inside it.
  bleed: { marginHorizontal: -12 },
  rowContent: {
    paddingLeft: 16,
    paddingRight: 32,
    paddingVertical: 4,
  },
});

const FeedFilterPanelComponent: React.FC<FeedFilterPanelProps> = ({
  visible,
  filters,
  onFiltersChange,
  categories = [],
  selectedCategory,
  onCategoryPress,
  onResetFilters,
  hidePostType,
  viewModeTab,
  hideContentAccess,
  hideSort,
  showFollowingSort = false,
  maxHeight = FEED_FILTER_MAX_HEIGHT,
  innerScrollEnabled = true,
  embedded = false,
  inactiveTextColor,
  navOverlap,
  chipRadius = PILL_BORDER_RADIUS,
  topSlot,
}) => {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const categorySearchMaterial = useSearchFieldMaterial();
  const [categorySearch, setCategorySearch] = useSurfaceDraft("components/Home/FeedFilterPanel.tsx:categorySearch", "");

  const SORT_OPTIONS = useMemo(() => [
    // Keep the default home sort at the leading edge of the filter row.
    { id: "createdAt" as SortOption, label: t("filters.latest") },
    { id: "score" as SortOption, label: t("filters.forYou", "For You") },
    ...(showFollowingSort
      ? [{ id: "following" as SortOption, label: t("filters.following") }]
      : []),
    { id: "likes" as SortOption, label: t("filters.mostLiked") },
    // No tipping in the iPhone app (App Store 3.1.1).
    ...(IS_APP_STORE_BUILD ? [] : [{ id: "tips" as SortOption, label: t("filters.mostTips") }]),
    { id: "views" as SortOption, label: t("filters.mostViewed") },
    { id: "comments" as SortOption, label: t("filters.mostComments") },
    { id: "random" as SortOption, label: t("filters.random") },
  ], [t, showFollowingSort]);

  const DATE_RANGE_OPTIONS = useMemo(() => [
    { id: "" as DateRangeOption, label: t("filters.all") },
    { id: "day" as DateRangeOption, label: t("leaderboard.day", "1d") },
    { id: "week" as DateRangeOption, label: t("leaderboard.week", "1w") },
    { id: "month" as DateRangeOption, label: t("leaderboard.month", "1m") },
    { id: "year" as DateRangeOption, label: t("leaderboard.year", "1y") },
  ], [t]);

  const POST_TYPE_OPTIONS = useMemo(() => [
    { id: "all" as PostTypeOption, label: t("filters.all") },
    { id: "video" as PostTypeOption, label: t("filters.videos") },
    { id: "feed-images" as PostTypeOption, label: t("filters.images") },
    { id: "feed-audio" as PostTypeOption, label: t("filters.audio") },
    { id: "article" as PostTypeOption, label: t("articles.label") },
    { id: "feed-simple" as PostTypeOption, label: t("filters.text") },
    { id: "live" as PostTypeOption, label: t("filters.live") },
  ], [t]);

  const CONTENT_ACCESS_OPTIONS = useMemo(() => [
    { id: "ppv" as ContentAccessOption, label: t("filters.ppv") },
    { id: "bounty" as ContentAccessOption, label: t("filters.bounty") },
    { id: "locked" as ContentAccessOption, label: t("filters.locked") },
  ], [t]);

  const categoryLabel = useCallback((cat: string) => {
    const key = topicLabels[cat.toLowerCase()];
    const fallback = cat.charAt(0).toUpperCase() + cat.slice(1);
    return key ? t(key, { defaultValue: fallback }) : fallback;
  }, [t]);
  const filteredCategories = useMemo(() => {
    if (!categorySearch.trim()) return categories;
    const query = categorySearch.trim().toLowerCase();
    return categories.filter((c) => c.toLowerCase().includes(query) || categoryLabel(c).toLowerCase().includes(query));
  }, [categories, categorySearch, categoryLabel]);

  const isVisible = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    isVisible.value = visible ? 1 : 0;
  }, [visible, isVisible]);

  // Until it is first opened, the panel draws nothing inside its zero-height
  // wrapper. Every chip (sorts, dates and every category) used to be built on
  // each render of the screen around it: ~340ms of Explore's first open on a
  // Galaxy S24+. Once opened it stays built, for its close and the next open.
  const [built, setBuilt] = useState(visible);
  if (visible && !built) setBuilt(true);

  const animatedStyle = useAnimatedStyle(() => {
    const targetHeight = isVisible.value ? maxHeight : 0;
    const targetOpacity = isVisible.value ? 1 : 0;
    return {
      height: withTiming(targetHeight, {
        duration: 250,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      }),
      opacity: withTiming(targetOpacity, {
        duration: 200,
        easing: Easing.ease,
      }),
    };
  });

  const handleSortChange = useCallback((sortBy: SortOption) => {
    onFiltersChange({ ...filters, sortBy });
  }, [filters, onFiltersChange]);

  const handleDateRangeChange = useCallback((dateRange: DateRangeOption) => {
    onFiltersChange({ ...filters, dateRange });
  }, [filters, onFiltersChange]);

  const handlePostTypeChange = useCallback((postType: PostTypeOption) => {
    onFiltersChange({ ...filters, postType });
  }, [filters, onFiltersChange]);

  const handleContentAccessToggle = useCallback((option: ContentAccessOption) => {
    const current = filters.contentAccess;
    const newAccess = current.includes(option)
      ? current.filter((o) => o !== option)
      : [...current, option];
    onFiltersChange({ ...filters, contentAccess: newAccess });
  }, [filters, onFiltersChange]);

  const handleSelectCategory = useCallback((cat: string) => {
    onCategoryPress?.(cat);
    setCategorySearch.complete(categorySearch, "");
  }, [onCategoryPress, setCategorySearch, categorySearch]);

  // A function, so a closed, never-opened panel does not even create the
  // chips' elements.
  const renderContent = () => (
    <>
      {/* System Light: the pale frost alone let dark feed tiles show through
          behind the labels. Paper under it, the frost on top. */}
      {!embedded && isLight ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: LIGHT_PAGE_FILL, borderRadius: navOverlap != null ? 12 : 15, opacity: 0.94 }]} /> : null}
      {/* Dark themes: the glass alone let feed text and pictures show through
          the labels. A near-solid dark sheet under the glass keeps them readable. */}
      {!embedded && !isLight ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "hsla(240,6%,6%,0.93)", borderRadius: navOverlap != null ? 12 : 15 }]} /> : null}
      {!embedded && <ChromeSurface radius={navOverlap != null ? 12 : 15} />}
      <ScrollView
        showsVerticalScrollIndicator={false}
        scrollEnabled={innerScrollEnabled}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={panelStyles.content}
      >
        {topSlot}
        {!hideSort && (
          <GlassFilterRow title={t("filters.sort").toUpperCase()}>
            {SORT_OPTIONS.map((option) => (
              <GlassPill
                radius={chipRadius}
                inactiveTextColor={inactiveTextColor}
                key={option.id}
                label={option.label}
                selected={filters.sortBy === option.id}
                onPress={() => handleSortChange(option.id)}
              />
            ))}
          </GlassFilterRow>
        )}

        {categories.length > 0 && (
          <View style={sectionStyles.section}>
            <Text style={sectionStyles.label}>{t("filters.category").toUpperCase()}</Text>
            <TextInput
              value={categorySearch}
              onChangeText={setCategorySearch}
              placeholder={t("filters.searchCategories")}
              placeholderTextColor="#808089"
              style={[panelStyles.searchInput, categorySearchMaterial.surface]}
              onFocus={categorySearchMaterial.onFocus}
              onBlur={categorySearchMaterial.onBlur}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <FadeEdgeRow>
              <GlassPill
                radius={chipRadius}
                inactiveTextColor={inactiveTextColor}
                label={t("filters.all")}
                selected={!selectedCategory}
                onPress={() => handleSelectCategory("All")}
              />
              {filteredCategories.map((cat) => (
                <GlassPill
                  radius={chipRadius}
                  inactiveTextColor={inactiveTextColor}
                  key={cat}
                  label={<TopicWord name={cat} />}
                  selected={selectedCategory === cat}
                  onPress={() => handleSelectCategory(cat)}
                />
              ))}
              {filteredCategories.length === 0 && categorySearch.trim() && (
                <Text style={panelStyles.noMatches}>{t("filters.noMatches")}</Text>
              )}
            </FadeEdgeRow>
          </View>
        )}

        <GlassFilterRow title={t("filters.uploadDate").toUpperCase()}>
          {DATE_RANGE_OPTIONS.map((option) => (
            <GlassPill
              radius={chipRadius}
              inactiveTextColor={inactiveTextColor}
              key={option.id || "all"}
              label={option.label}
              selected={filters.dateRange === option.id}
              onPress={() => handleDateRangeChange(option.id)}
            />
          ))}
        </GlassFilterRow>

        {!hidePostType && (
          <GlassFilterRow title={t("filters.postType").toUpperCase()}>
            {POST_TYPE_OPTIONS.map((option) => (
              <GlassPill
                radius={chipRadius}
                inactiveTextColor={inactiveTextColor}
                key={option.id}
                label={option.label}
                selected={filters.postType === option.id}
                onPress={() => handlePostTypeChange(option.id)}
              />
            ))}
          </GlassFilterRow>
        )}

        {viewModeTab ? (
          <FeedViewFilterRow tab={viewModeTab} chipRadius={chipRadius} inactiveTextColor={inactiveTextColor} />
        ) : null}

        {/* PPV, bounty and holdings filters: none of those posts show in the
            App Store build (config/storefront). */}
        {!hideContentAccess && DIGITAL_PURCHASES_ENABLED && (
          <View style={[sectionStyles.section, { marginBottom: 0 }]}>
            <Text style={sectionStyles.label}>{t("filters.contentAccess").toUpperCase()}</Text>
            <FadeEdgeRow>
              {CONTENT_ACCESS_OPTIONS.map((option) => (
                <GlassPill
                  radius={chipRadius}
                  inactiveTextColor={inactiveTextColor}
                  key={option.id}
                  label={option.label}
                  selected={filters.contentAccess.includes(option.id)}
                  onPress={() => handleContentAccessToggle(option.id)}
                />
              ))}
            </FadeEdgeRow>
          </View>
        )}
      </ScrollView>

      {/* Pinned to the panel rather than to the bottom of the scrolling
          content. Inside the ScrollView it sat on top of the last pill row, so
          the row took the touch as a scroll gesture and the press was cancelled
          — the button looked dead. Out here it owns its corner, and hitSlop
          gives the 26pt icon a thumb-sized target. */}
      {onResetFilters && (
        <TouchableOpacity
          onPress={onResetFilters}
          activeOpacity={0.6}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel={t("filters.resetFilters")}
          style={panelStyles.resetButton}
        >
          <Icon name="RefreshCw" size={14} color={inactiveTextColor ?? "#808089"} />
        </TouchableOpacity>
      )}
    </>
  );

  if (navOverlap != null) {
    return visible ? (
      <Animated.View entering={menuEnter} exiting={menuExit} style={panelStyles.drawerWrap}>
        <View style={[panelStyles.drawer, { height: maxHeight + navOverlap, paddingTop: navOverlap }]}>
          {renderContent()}
        </View>
      </Animated.View>
    ) : null;
  }

  return (
    <Animated.View style={[animatedStyle, embedded ? panelStyles.embeddedOuterWrap : panelStyles.outerWrap]}>
      {built ? renderContent() : null}
    </Animated.View>
  );
};

const panelStyles = StyleSheet.create({
  drawerWrap: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    zIndex: 1,
    overflow: 'hidden',
  },
  drawer: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  embeddedOuterWrap: {
    overflow: "hidden",
  },
  outerWrap: {
    overflow: "hidden",
    borderRadius: 15,
    marginHorizontal: 8,
  },
  content: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 4,
  },
  searchInput: {
    backgroundColor: "#27272a",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    fontSize: 12,
    color: "#e4e4e7",
    marginBottom: 4,
  },
  noMatches: {
    fontSize: 12,
    color: "#808089",
    paddingVertical: 6,
  },
  resetButton: {
    position: "absolute",
    bottom: 6,
    right: 6,
    padding: 6,
    borderRadius: 8,
    zIndex: 10,
  },
});

export const FeedFilterPanel = memo(FeedFilterPanelComponent);
export default FeedFilterPanel;
