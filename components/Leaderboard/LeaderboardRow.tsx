import BadgeArtwork from "../common/BadgeArtwork";
import React from "react";
import { formatAffiliateViews } from "../../libs/format-count";
import { View, Text, StyleSheet, TouchableOpacity, ImageSourcePropType } from "react-native";
import SmartImage from "../common/SmartImage";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import { truncate } from "../../libs/strings.util";
import { formatCompactNumber } from "../../libs/numbers.util";
import { getBadgeHoverOpticalStyle as getBadgeOpticalStyle, getBadgeUrlFor } from "../../libs/misc";
import { getEntryValue, isHidden } from "../../libs/leaderboard-rules";
import type { LeaderboardPeriod } from "../../services/leaderboard.service";
import { liveTime, type LiveMetric } from "../../libs/live-board";
import { LiveDot } from "../common/LiveDot";
import type { SortCategory } from "./LeaderboardCategoryPills";
import { holdPerson } from "../../libs/item-menu";

export interface LBRow {
  rank: number;
  account: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  /** Null when the holder hides their balance. */
  total: number | null;
  sentTips: number;
  receivedTips: number;
  followers: number;
  likes: number;
  subscribers: number;
  directReferrals?: number;
  secondaryReferrals?: number;
  /** Affiliates board, "Link views" switch: visitors who opened the invite link. */
  linkViews?: number;
  /** OG challenge: DHB the brought-back holders hold. */
  ogDhb?: number;
  delta?: number;
  badgeBalance?: number;
  badgeLock?: unknown;
  hideBadgeAndBalance?: boolean;
  /** Live board: seconds of the longest stream, all live time, and how many streams. */
  liveLongest?: number;
  liveTotal?: number;
  linkedWallets?: number;
  liveStreams?: number;
  liveTitle?: string;
  liveAt?: string;
  isLive?: boolean;
}

// Medal images for the top ten, the same set web draws.
const MEDAL_IMAGES: Record<number, ImageSourcePropType> = {
  1: require("../../assets/badges/1-medal.png"),
  2: require("../../assets/badges/2-medal.png"),
  3: require("../../assets/badges/3-medal.png"),
  4: require("../../assets/badges/4-medal.png"),
  5: require("../../assets/badges/5-medal.png"),
  6: require("../../assets/badges/6-medal.png"),
  7: require("../../assets/badges/7-medal.png"),
  8: require("../../assets/badges/8-medal.png"),
  9: require("../../assets/badges/9-medal.png"),
  10: require("../../assets/badges/10-medal.png"),
};

const DHB_SORTS: ReadonlySet<SortCategory> = new Set(["holdings", "sentTips", "receivedTips"]);

interface Props {
  item: LBRow;
  sort: SortCategory;
  period: LeaderboardPeriod;
  /** Live board only: which of its two figures the row shows. */
  liveMetric?: LiveMetric;
  onPress: (username: string) => void;
}

const LeaderboardRowItem: React.FC<Props> = ({ item, sort, period, liveMetric = "longest", onPress }) => {
  const { t, i18n } = useTranslation();
  const linkViews = sort === "affiliates" ? item.linkViews : undefined;
  const medalImage = MEDAL_IMAGES[item.rank];
  const referralBoard = sort === "affiliates" || sort === "ogChallenge";
  const hidden = !referralBoard && isHidden(item);
  // The badge reads badgeBalance and the grandfather lock off the row itself;
  // `total` is only the fallback the API used before badgeBalance existed.
  const badgeImage = hidden
    ? undefined
    : getBadgeUrlFor({ ...item, badgeBalance: item.badgeBalance ?? item.total ?? 0 });

  const value = getEntryValue(item, referralBoard ? "affiliates" : sort, period);
  const isDelta = period !== "all" && !referralBoard && typeof item.delta === "number";
  const withUnit = (text: string) => (DHB_SORTS.has(sort) ? t("leaderboard.tokenAmount", { amount: text }) : text);

  let subline = item.username ? `@${item.username}` : "";
  if (sort === "holdings" && !referralBoard && item.linkedWallets) {
    subline = [subline, t("leaderboard.linkedWallets", { count: item.linkedWallets })].filter(Boolean).join(" · ");
  }
  if (sort === "live") {
    if (liveMetric === "total") {
      subline = t("leaderboard.liveStreams", { count: item.liveStreams ?? 0 });
    } else {
      const day = item.liveAt
        ? new Date(item.liveAt).toLocaleDateString(i18n.language, { weekday: "short", day: "numeric", month: "short" })
        : "";
      subline = [day, item.liveTitle].filter(Boolean).join(" · ") || subline;
    }
  }

  let valueText: string;
  let valueSub: string | null = null;
  let valueClass = "text-white";
  if (sort === "live") {
    const { h, m } = liveTime((liveMetric === "longest" ? item.liveLongest : item.liveTotal) ?? 0);
    valueText = !h ? t("leaderboard.liveMinutes", { m }) : m ? t("leaderboard.liveHours", { h, m }) : t("leaderboard.liveHoursOnly", { h });
  } else if (hidden) {
    valueText = t("leaderboard.hidden");
    valueClass = "text-theme-neutrals-500";
  } else if (sort === "ogChallenge") {
    const holders = t("leaderboard.ogHolders", { count: item.directReferrals ?? 0, defaultValue: "{{count}} OG holders" });
    valueText = holders;
    // Two lines so the DHB total never squeezes the name on a phone.
    valueSub = item.ogDhb ? t("leaderboard.tokenAmount", { amount: formatCompactNumber(item.ogDhb) }) : null;
  } else if (typeof linkViews === "number") {
    valueText = t("leaderboard.linkViewsCount", {
      count: linkViews,
      views: formatAffiliateViews(linkViews, i18n.language),
      interpolation: { alwaysFormat: false }, // Keep the counter formatter from shortening views.
    });
  } else if (sort === "affiliates") {
    const direct = t("leaderboard.directReferrals", { count: item.directReferrals ?? 0 });
    // Tier 2 is only meaningful once someone has it, so it stays off the row
    // rather than showing a column of zeroes.
    valueText = item.secondaryReferrals
      ? `${direct} · ${t("leaderboard.secondaryReferrals", { count: item.secondaryReferrals })}`
      : direct;
  } else if (isDelta) {
    const prefix = value > 0 ? "+" : "";
    valueText = withUnit(`${prefix}${formatCompactNumber(value)}`);
    if (Math.abs(value) > 0.01) valueClass = value > 0 ? "text-theme-green-400" : "text-theme-red-400";
  } else {
    valueText = withUnit(formatCompactNumber(value));
  }

  return (
    <TouchableOpacity
      onPress={() => onPress(item.username || item.account)}
      onLongPress={() => holdPerson(
        { address: item.account, username: item.username, displayName: item.displayName, avatarImageUrl: item.avatarUrl },
        () => onPress(item.username || item.account),
      )}
      activeOpacity={0.7}
      className="flex-row items-center px-4 py-3.5"
    >
      {/* Rank */}
      <View className="w-9 items-center justify-center">
        {medalImage ? (
          <SmartImage source={medalImage} style={{ width: 28, height: 28 }} contentFit="contain" />
        ) : (
          <Text className="text-theme-neutrals-400 text-sm font-semibold">
            {item.rank}
          </Text>
        )}
      </View>

      {/* Avatar + Name */}
      <View className="flex-1 flex-row items-center ml-2">
        <Avatar uri={item.avatarUrl} size={40} className="mr-3" name={item.displayName || item.username || item.account} />
        <View className="flex-shrink">
          <View className="flex-row items-baseline">
            <Text className="text-white text-sm font-semibold" numberOfLines={1}>
              {item.displayName || item.username || truncate(item.account, 10, "..")}
            </Text>
            {badgeImage ? (
              <BadgeArtwork source={badgeImage} style={getBadgeOpticalStyle(badgeImage, 14)} contentFit="contain" />
            ) : null}
            {sort === "live" && item.isLive ? (
              <View style={styles.onAir}>
                <LiveDot size={5} />
                <Text style={styles.onAirText}>{t("leaderboard.live")}</Text>
              </View>
            ) : null}
          </View>
          {subline ? (
            <Text className="text-theme-neutrals-500 text-xs mt-0.5" numberOfLines={1}>
              {subline}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Metric */}
      <View className="ml-2 items-end" style={linkViews != null ? { maxWidth: "45%" } : undefined}>
        <Text className={`${valueClass} text-sm font-bold`} numberOfLines={linkViews != null ? undefined : 1}>
          {valueText}
        </Text>
        {valueSub ? (
          <Text className="text-theme-neutrals-400 text-xs font-semibold mt-0.5" numberOfLines={1}>
            {valueSub}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  onAir: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 4,
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
    backgroundColor: "rgba(0,0,0,0.8)",
    flexShrink: 0,
  },
  onAirText: { color: "hsla(0, 0%, 100%, 1)", fontSize: 10, fontWeight: "700", textTransform: "uppercase" },
});

export default React.memo(LeaderboardRowItem);
