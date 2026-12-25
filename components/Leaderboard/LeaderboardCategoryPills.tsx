import React from "react";
import { StyleSheet } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { PageTabs } from "../page/PageKit";
import { IS_APP_STORE_BUILD } from "../../config/storefront";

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
  const { theme } = useAppTheme();
  const plain = theme === "scroller";

  return (
    <PageTabs<PillKey>
      value={active}
      onChange={onSelect}
      style={plain ? styles.plain : { paddingHorizontal: 16, paddingTop: 10 }}
      tabs={VISIBLE_CATEGORIES.map((cat) => ({
        id: cat.key,
        label: t(cat.label),
        // Scroller's tabs are words only.
        icon: plain ? undefined : (ink: string) => <Ionicons name={cat.icon} size={14} color={ink} />,
      }))}
    />
  );
};

const styles = StyleSheet.create({
  plain: { paddingHorizontal: 4, paddingTop: 0 },
});

export default React.memo(LeaderboardCategoryPills);
