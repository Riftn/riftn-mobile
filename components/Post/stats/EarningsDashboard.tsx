/**
 * Post Info > Earnings for the creator: what the post earned, where it came
 * from, what went to Riftn and to fraction holders, what they kept, and the
 * latest money moves. Same layout as web's EarningsDashboard. Amounts are
 * exact token figures; only people counts are shortened.
 */
import React from "react";
import { Pressable, Text, View, type TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { formatPostDate } from "../../../i18n/post-timestamp";
import type { PostEarnings, PostEarningsMove } from "../../../services/post-stats.service";
import { CoinAmount } from "../../common/TokenAmount";
import { StatsCard, TileGrid, fmt, s } from "./StatsParts";
import { personName } from "../../../libs/person-name";

export type EarningsRange = "7" | "30" | "90" | "all";

/** Exact token figure, at most 2 decimals. */
export const fmtTokens = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

const sum = (list: number[] | undefined, range: EarningsRange) => {
  const values = list ?? [];
  return (range === "all" ? values : values.slice(-Number(range))).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
};

/** Totals for the picked range: the per-day series for 7 / 30 days, the all-time totals otherwise. */
export function earningsForRange(e: PostEarnings, range: EarningsRange) {
  if (range === "all") return e.totals;
  const tips = sum(e.daily.tips, range);
  const ppv = sum(e.daily.ppv, range);
  const ads = sum(e.daily.ads, range);
  const fractionSales = sum(e.daily.fractionSales, range);
  const fees = sum(e.daily.fees, range);
  const holders = sum(e.daily.holders, range);
  const gross = tips + ppv + ads + fractionSales;
  return { tips, ppv, ads, fractionSales, gross, fees, holders, net: gross - fees - holders };
}

/** Solid white faded by opacity, so the System Light tone pass keeps the steps. */
const SHADES = [1, 0.65, 0.4, 0.25];

function MoneyTile({ label, amount, sub }: { label: string; amount: number; sub: string }) {
  return (
    <View style={s.tile}>
      <Text style={s.tileLabel}>{label}</Text>
      <CoinAmount amount={fmtTokens(amount)} size={16} style={s.tileValue} />
      <Text style={s.sub}>{sub}</Text>
    </View>
  );
}

function Row({ label, value, strong, faint, coin }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; faint?: boolean; coin?: boolean }) {
  const color = faint ? "rgba(255,255,255,0.7)" : "#FFFFFF";
  const valueStyle: TextStyle = { color, fontSize: 14, fontWeight: strong || !faint ? "700" : "400", fontVariant: ["tabular-nums"] };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>{label}</View>
      {coin ? (
        <View style={{ flexShrink: 0, maxWidth: "60%" }}><CoinAmount amount={value} size={14} style={valueStyle} /></View>
      ) : (
        <Text style={valueStyle}>{value}</Text>
      )}
    </View>
  );
}

function MoveRow({ move, first }: { move: PostEarningsMove; first: boolean }) {
  const { t, i18n } = useTranslation();
  const name = personName(move);
  const what =
    move.kind === "tip" ? t("postStats.moveTip", { name })
    : move.kind === "ppv" ? t("postStats.movePpv", { name })
    : move.kind === "fraction_sale" ? t("postStats.moveFractionSale", { name })
    : move.kind === "ad" ? t("postStats.moveAd")
    : t("postStats.moveHolders", { n: fmt(move.holders ?? 1) });
  const out = move.amount < 0;
  return (
    <View
      style={{
        flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
        paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: "rgba(255,255,255,0.1)",
        paddingTop: first ? 0 : 10,
      }}
    >
      <Text style={{ flex: 1, color: "#FFFFFF", fontSize: 14 }} numberOfLines={1}>
        {what}
        <Text style={{ color: "rgba(255,255,255,0.5)" }}> · {formatPostDate(new Date(move.at), i18n.language, { day: "numeric", month: "short" })}</Text>
      </Text>
      <Text style={{ color: out ? "rgba(255,255,255,0.7)" : "#FFFFFF", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
        {out ? "−" : "+"}{fmtTokens(Math.abs(move.amount))}
      </Text>
    </View>
  );
}

export default function EarningsDashboard({ earnings, range, people }: { earnings: PostEarnings; range: EarningsRange; people: number }) {
  const { t } = useTranslation();
  const [all, setAll] = React.useState(false);
  const totals = earningsForRange(earnings, range);
  const perFraction = earnings.supply > 0 ? (totals.tips + totals.ppv + totals.ads) / earnings.supply : 0;
  const payPct = people > 0 ? Math.min(100, (earnings.payers / people) * 100) : 0;
  const sources = [
    { key: "tips", label: t("postStats.srcTips"), value: totals.tips },
    { key: "ppv", label: t("postStats.srcPpv"), value: totals.ppv },
    { key: "fractionSales", label: t("postStats.srcFractionSales"), value: totals.fractionSales },
    { key: "ads", label: t("postStats.srcAds"), value: totals.ads },
  ];
  const since = range === "all" ? 0 : Date.now() - Number(range) * 86_400_000;
  const moves = earnings.moves.filter((m) => new Date(m.at).getTime() >= since);
  const shown = all ? moves : moves.slice(0, 5);
  const title = range === "all" ? t("postStats.rangeTitleAll") : t("postStats.rangeTitleDays", { n: range });

  return (
    <View style={{ gap: 16 }}>
      <StatsCard title={title} aside={t("postStats.rangeTotals")}>
        <TileGrid cols={2}>
          <MoneyTile label={t("postStats.earnTotal")} amount={totals.gross} sub={t("postStats.earnTotalSub")} />
          <MoneyTile label={t("postStats.earnNet")} amount={totals.net} sub={t("postStats.earnNetSub")} />
          <MoneyTile label={t("postStats.earnPerFraction")} amount={perFraction} sub={t("postStats.earnPerFractionSub", { n: fmt(earnings.supply) })} />
          <View style={s.tile}>
            <Text style={s.tileLabel}>{t("postStats.earnSupporters")}</Text>
            <Text style={s.tileValue} numberOfLines={1}>{t("postStats.earnSupportersValue", { n: fmt(earnings.payers), people: fmt(people) })}</Text>
            <Text style={s.sub}>
              {t("postStats.earnSupportersSub", { pct: payPct > 0 && payPct < 0.1 ? "<0.1" : payPct.toFixed(1).replace(/\.0$/, "") })}
            </Text>
          </View>
        </TileGrid>
      </StatsCard>

      <StatsCard title={t("postStats.earnSources")}>
        {totals.gross > 0 ? (
          <View style={[s.track, { gap: 2 }]}>
            {sources.map((src, i) => (src.value > 0 ? (
              <View key={src.key} style={{ height: "100%", width: `${(src.value / totals.gross) * 100}%`, backgroundColor: "#FFFFFF", opacity: SHADES[i] }} />
            ) : null))}
          </View>
        ) : null}
        {sources.map((src, i) => (
          <Row
            key={src.key}
            label={<>
              <View style={[s.legendDot, { width: 8, height: 8, borderRadius: 4, opacity: SHADES[i] }]} />
              <Text style={{ color: "#FFFFFF", fontSize: 14, flexShrink: 1 }} numberOfLines={1}>{src.label}</Text>
            </>}
            value={fmtTokens(src.value)}
          />
        ))}
        <View style={{ height: 1, backgroundColor: "rgba(255,255,255,0.1)" }} />
        <Row faint label={<Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 14 }}>{t("postStats.earnFee")}</Text>} value={`−${fmtTokens(totals.fees)}`} />
        <Row faint label={<Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 14 }} numberOfLines={1}>{t("postStats.earnHolders")}</Text>} value={`−${fmtTokens(totals.holders)}`} />
        <Row
          strong
          label={<Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "700" }}>{t("postStats.earnNet")}</Text>}
          coin
          value={fmtTokens(totals.net)}
        />
      </StatsCard>

      <View style={s.card}>
        <View style={s.cardHead}>
          <Text style={s.cardTitle}>{t("postStats.earnMoves")}</Text>
          {moves.length > 5 ? (
            <Pressable onPress={() => setAll((v) => !v)} hitSlop={12} accessibilityRole="button">
              <Text style={s.cardAside}>{all ? t("postStats.earnSeeLess") : t("postStats.earnSeeAll")}</Text>
            </Pressable>
          ) : null}
        </View>
        {shown.length ? (
          <View>{shown.map((m, i) => <MoveRow key={`${m.at}-${i}`} move={m} first={i === 0} />)}</View>
        ) : (
          <Text style={s.muted}>{t("postStats.earnNoMoves")}</Text>
        )}
      </View>
    </View>
  );
}
