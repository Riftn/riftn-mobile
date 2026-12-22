import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { I18nManager, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { PageTabs, useFlatPage } from "../page/PageKit";
import { IS_APP_STORE_BUILD } from "../../config/storefront";

// The canvas themes whose accent chip carries white ink (PageKit's rule).
const BRIGHT_INK_THEMES = new Set<string>(["hazy", "swarms", "lavalamp", "island"]);

export type SortCategory =
  | "holdings"
  | "sentTips"
  | "receivedTips"
  | "followers"
  | "likes"
  | "subscribers"
  | "live"
  | "affiliates"
  | "ogChallenge";

// Every pill ranks Riftn members; the Top 100 market table is not a leaderboard.
export type PillKey = SortCategory;

interface CategoryDef {
  key: PillKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

// `label` is an i18n key; the screen is translated and these pills were the
// one English strip left on it.
const CATEGORIES: CategoryDef[] = [
  { key: "holdings", label: "leaderboard.holdings", icon: "wallet-outline" },
  { key: "sentTips", label: "leaderboard.spent", icon: "arrow-up-outline" },
  { key: "receivedTips", label: "leaderboard.earned", icon: "card-outline" },
  { key: "followers", label: "leaderboard.followers", icon: "people-outline" },
  { key: "likes", label: "leaderboard.likes", icon: "heart-outline" },
  { key: "subscribers", label: "leaderboard.subscribers", icon: "star-outline" },
  { key: "live", label: "leaderboard.live", icon: "radio-outline" },
  { key: "affiliates", label: "leaderboard.affiliates", icon: "share-social-outline" },
  // Invites that brought back original DHB holders (services/og-challenge-leaderboard).
  { key: "ogChallenge", label: "leaderboard.ogChallenge", icon: "trophy-outline" },
];

// The iPhone app ranks people by follows, likes and subscribers only: token
// holdings and tip totals stay on the web.
const APP_STORE_HIDDEN: ReadonlySet<PillKey> = new Set<PillKey>(["holdings", "sentTips", "receivedTips", "affiliates", "ogChallenge"]);
const VISIBLE_CATEGORIES = IS_APP_STORE_BUILD
  ? CATEGORIES.filter((c) => !APP_STORE_HIDDEN.has(c.key))
  : CATEGORIES;

export const DEFAULT_SORT_CATEGORY: SortCategory = IS_APP_STORE_BUILD ? "followers" : "holdings";

interface Props {
  active: SortCategory;
  onSelect: (cat: PillKey) => void;
}

const LeaderboardCategoryPills: React.FC<Props> = ({ active, onSelect }) => {
  const { t } = useTranslation();
  const { theme, colors } = useAppTheme();
  const flat = useFlatPage();
  const plain = theme === "scroller";
  const activeInk = !flat && BRIGHT_INK_THEMES.has(theme) ? "#FFFFFF" : "#0B0B0C";

  // Reorder so the active category is always first.
  const ordered = useMemo(() => {
    const idx = VISIBLE_CATEGORIES.findIndex((c) => c.key === active);
    if (idx <= 0) return VISIBLE_CATEGORIES;
    return [VISIBLE_CATEGORIES[idx], ...VISIBLE_CATEGORIES.filter((_, i) => i !== idx)];
  }, [active]);

  const handleChange = useCallback((key: PillKey) => onSelect(key), [onSelect]);

  // The strip is wider than the phone: a chevron on the side with more to see
  // says it swipes, and a tap pages it along.
  const scroller = useRef<ScrollView>(null);
  const x = useRef(0);
  const sizes = useRef({ view: 0, content: 0 });
  const [edges, setEdges] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const { view, content } = sizes.current;
    const max = Math.max(0, content - view);
    const start = x.current > 4;
    const end = max - x.current > 4;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    x.current = e.nativeEvent.contentOffset.x;
    measure();
  }, [measure]);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    sizes.current.view = e.nativeEvent.layout.width;
    measure();
  }, [measure]);
  const onContentSizeChange = useCallback((w: number) => {
    sizes.current.content = w;
    measure();
  }, [measure]);
  // A new category remounts the strip at its start.
  useEffect(() => {
    x.current = 0;
    measure();
  }, [active, measure]);
  const page = useCallback((dir: -1 | 1) => {
    const { view, content } = sizes.current;
    const max = Math.max(0, content - view);
    const next = Math.max(0, Math.min(max, x.current + dir * Math.max(120, view * 0.7)));
    scroller.current?.scrollTo({ x: next, animated: true });
  }, []);
  const chevron = (dir: -1 | 1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(dir < 0 ? "common.previous" : "common.next")}
      onPress={() => page(dir)}
      hitSlop={8}
      style={({ pressed }) => [{ position: "absolute", top: 10, bottom: 0, justifyContent: "center", opacity: pressed ? 0.85 : 1 }, dir < 0 ? { start: 4 } : { end: 4 }]}
    >
      <View style={{ width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }}>
        <Ionicons
          name={(dir < 0) !== I18nManager.isRTL ? "chevron-back" : "chevron-forward"}
          size={16}
          color={colors.foreground}
        />
      </View>
    </Pressable>
  );

  return (
    <View>
    <PageTabs<PillKey>
      // Remounting on a new category puts the strip back at its start, where
      // the active chip now sits.
      key={active}
      value={active}
      onChange={handleChange}
      scrollRef={scroller}
      scrollProps={{ onScroll, onLayout, onContentSizeChange, scrollEventThrottle: 32 }}
      style={plain ? styles.plain : { paddingHorizontal: 16, paddingTop: 10 }}
      tabs={ordered.map((cat) => ({
        id: cat.key,
        label: t(cat.label),
        // Scroller's tabs are words only.
        icon: plain ? undefined : (
          <Ionicons
            name={cat.icon}
            size={14}
            color={active === cat.key ? activeInk : "rgba(255,255,255,0.72)"}
          />
        ),
      }))}
    />
    {!plain && edges.start && chevron(-1)}
    {!plain && edges.end && chevron(1)}
    </View>
  );
};

const styles = StyleSheet.create({
  plain: { paddingHorizontal: 4, paddingTop: 0 },
});

export default React.memo(LeaderboardCategoryPills);
