import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useUser } from "../../context/AuthContext";
import { useAppTokenStakingStats } from "../../hooks/useAppTokens";
import { useTokenPrices } from "../../hooks/useStores";
import { formatCount } from "../../libs/format-count";
import { ScreenNames } from "../../navigation/ScreenNames";
import BadgeProgress from "../Badge/BadgeProgress";
import { useKitColors } from "../page/PageKit";
import { AppTokenStaking } from "./AppTokenStaking";
import { FanBadgeEntry } from "../FanBadge/FanBadgeEntry";

/** Fixed RIFT supply, the same figure the web staking page divides by. */
const TOTAL_SUPPLY = 4_200_000_000;

const MUTED = "rgba(255,255,255,0.55)";
const FAINT = "rgba(255,255,255,0.4)";

/** Totals in the same short shape as riftn.com/app/staking (412.87M, $487.19K). */
function short(value: number): string {
  const cut = (n: number) => (Math.floor(n * 100) / 100).toFixed(2);
  if (value >= 1_000_000_000) return cut(value / 1_000_000_000) + "B";
  if (value >= 1_000_000) return cut(value / 1_000_000) + "M";
  if (value >= 1_000) return cut(value / 1_000) + "K";
  return String(Math.floor(value));
}

function usd(value: number): string {
  return "$" + (value >= 1_000 ? short(value) : value.toFixed(2));
}

/**
 * The in-app staking page: everyone's totals, the stake form, the badge ladder
 * and what staking unlocks. Same parts and order as riftn.com/app/staking.
 */
export function AppStakingPage() {
  const c = useKitColors();
  const user = useUser();
  return (
    <View style={{ gap: 28 }}>
      <Stats />
      <Rule color={c.hairline} />
      <AppTokenStaking />
      <FanBadgeEntry />
      <Rule color={c.hairline} />
      <BadgeProgress balance={user?.badgeBalance ?? 0} lock={user?.badgeLock ?? null} />
      <Rule color={c.hairline} />
      <WhyStake />
    </View>
  );
}

function Rule({ color }: { color: string }) {
  return <View style={{ height: 1, backgroundColor: color }} />;
}

function Stats() {
  const { t } = useTranslation();
  const c = useKitColors();
  const stats = useAppTokenStakingStats();
  const prices = useTokenPrices();
  const total = Number(stats.data?.totalStaked ?? NaN);
  const known = Number.isFinite(total);
  const price = prices.data?.DHB ?? 0;
  const share = known ? (total / TOTAL_SUPPLY) * 100 : 0;
  const cells = [
    {
      label: t("staking.totalStaked"),
      value: known ? short(total) : "—",
      sub: known ? `${share.toFixed(1)}% ${t("staking.ofSupply")}` : " ",
    },
    { label: t("staking.stakers", "Stakers"), value: stats.data ? formatCount(stats.data.stakers) : "—", sub: " " },
    { label: t("staking.totalValueLocked"), value: known && price > 0 ? usd(total * price) : "—", sub: " " },
  ];
  return (
    <View style={{ flexDirection: "row" }}>
      {cells.map((cell, i) => (
        <View key={cell.label} style={{
          flex: 1, paddingLeft: i === 0 ? 0 : 12, paddingRight: i === cells.length - 1 ? 0 : 12,
          borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: c.hairline,
        }}>
          {/* Room for two lines in each, so the numbers stand in one row. */}
          <Text numberOfLines={2} style={{ minHeight: 32, fontSize: 12, lineHeight: 16, color: MUTED }}>{cell.label}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
            style={{ marginTop: 6, fontSize: 18, fontWeight: "700", color: "#FFFFFF", fontVariant: ["tabular-nums"] }}>
            {cell.value}
          </Text>
          <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 11, color: FAINT }}>{cell.sub}</Text>
        </View>
      ))}
    </View>
  );
}

const PERKS = ["profitShareDesc", "trendingBoosts", "increasedLimitsDesc", "earlyAccessDesc", "enhancedExperienceDesc", "airdropsDesc"] as const;

function WhyStake() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ fontSize: 15, fontWeight: "600", color: "#FFFFFF" }}>{t("staking.unlockBenefits")}</Text>
      {PERKS.map((perk) => (
        <View key={perk} style={{ flexDirection: "row", gap: 10 }}>
          <Ionicons name="checkmark" size={16} color="#FFFFFF" style={{ marginTop: 2 }} />
          <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: MUTED }}>{t(`staking.${perk}`)}</Text>
        </View>
      ))}
      <Pressable accessibilityRole="link" onPress={() => navigation.navigate(ScreenNames.SuperPowers)}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", minHeight: 44, opacity: pressed ? 0.7 : 1 })}>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: "600", color: "#FFFFFF" }}>{t("staking.superPowers")}</Text>
        <Ionicons name="chevron-forward" size={16} color={FAINT} />
      </Pressable>
    </View>
  );
}
