import { namedSources } from "./sourceNames";
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Svg, { Rect } from "react-native-svg";
import { PageSection } from "../page/PageKit";
import { IS_APP_STORE_BUILD } from "../../config/storefront";
import { useAppTheme } from "../../context/ThemeContext";
import FinanceLedgerSheet, { type FinanceLedgerTarget } from "./FinanceLedgerSheet";
interface FinanceAccountingDay {
  date: string;
  revenue: Record<string, number>;
  costs: Record<string, number>;
}

interface Source {
  id: string;
  label: string;
  kind: "revenue" | "cost";
  group: string;
  origin?: string;
  status: "ok" | "partial" | "unavailable";
}
interface FinanceStats {
  ok: true;
  fetchedAt?: string;
  days: FinanceAccountingDay[];
  sources: Source[];
  notes?: string[];
  provenance?: { expenseAllocation?: string };
  taxSplit?: { period: { from: string; to: string }; shared: { usd: number } };
}

const endpoint = "https://riftn.com/api/finance-stats";
/**
 * The last day of the original token years. Every day up to it is History,
 * shown in its own section and never added into today, this month or the
 * monthly chart. Same line as the website.
 */
const HISTORY_END = "2023-12-31";
const HISTORY_LAST_YEAR = HISTORY_END.slice(0, 4);
const LIVE_MONTHS = 12;
const isHistorySource = (source: Source) => source.group === "tax";

// One formatter, built on first use: toLocaleString builds a new one on every
// call, which is slow on Hermes, and every source row calls this.
let usdFormat: Intl.NumberFormat | null = null;
const usd = (value: number) =>
  (usdFormat ??= new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })).format(value);
const sum = (values: Record<string, number>) => Object.values(values).reduce((total, value) => total + value, 0);

interface Totals { revenue: Map<string, number>; costs: Map<string, number>; revenueTotal: number; costTotal: number }
function totalsOf(rows: FinanceAccountingDay[]): Totals {
  const totals = { revenue: new Map<string, number>(), costs: new Map<string, number>() };
  for (const row of rows) {
    for (const kind of ["revenue", "costs"] as const) {
      for (const [id, value] of Object.entries(row[kind])) totals[kind].set(id, (totals[kind].get(id) ?? 0) + value);
    }
  }
  return {
    ...totals,
    revenueTotal: [...totals.revenue.values()].reduce((a, b) => a + b, 0),
    costTotal: [...totals.costs.values()].reduce((a, b) => a + b, 0),
  };
}

interface MonthRow { month: string; revenue: number; confirmed: number; estimated: number }
function monthsOf(rows: FinanceAccountingDay[], estimates: Set<string>): MonthRow[] {
  const months = new Map<string, MonthRow>();
  for (const row of rows) {
    const key = row.date.slice(0, 7);
    const month = months.get(key) ?? { month: key, revenue: 0, confirmed: 0, estimated: 0 };
    month.revenue += sum(row.revenue);
    for (const [id, value] of Object.entries(row.costs)) {
      if (estimates.has(id)) month.estimated += value;
      else month.confirmed += value;
    }
    months.set(key, month);
  }
  return [...months.values()];
}

/** Revenue over costs: under one percent is not zero, and past ten times over it reads as a multiple. */
function covered(revenue: number, costs: number): string {
  if (costs <= 0) return "—";
  const pct = (revenue / costs) * 100;
  if (pct > 0 && pct < 1) return "<1%";
  if (pct >= 1000) return `${Math.round(pct / 100).toLocaleString("en-US")}×`;
  return `${Math.round(Math.max(0, pct))}%`;
}

function monthName(month: string, language: string): string {
  const when = new Date(`${month}-01T00:00:00Z`);
  const options: Intl.DateTimeFormatOptions = { month: "long", year: "numeric", timeZone: "UTC" };
  try {
    return when.toLocaleDateString(language || "en", options);
  } catch {
    return when.toLocaleDateString("en", options);
  }
}

const shortMonth = (month: string) => `${parseInt(month.slice(5), 10)}/${month.slice(2, 4)}`;

/** Revenue against costs per month; costs stack what was billed under what was only estimated. */
function MonthlyBars({ rows }: { rows: MonthRow[] }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const muted = { color: colors.mutedForeground };
  if (rows.length === 0) return <Text style={[styles.note, muted]}>{t("stats.notEnoughHistory")}</Text>;
  // Section inset: 8pt margin + 16pt padding a side on the canvas themes.
  const chartWidth = Math.max(260, width - 48);
  const height = 140;
  const maximum = Math.max(1, ...rows.map(row => Math.max(row.revenue, row.confirmed + row.estimated)));
  const slot = chartWidth / rows.length;
  const bar = Math.max(1, (slot * 0.8) / 2);
  const y = (value: number) => (Math.max(0, value) / maximum) * (height - 4);
  const hasEstimate = rows.some(row => row.estimated >= 0.005);
  return (
    <View>
      <Svg width={chartWidth} height={height} accessibilityLabel={t("stats.money.monthlyTitle")}>
        {rows.map((row, index) => {
          const x = index * slot + slot * 0.1;
          const confirmed = y(row.confirmed);
          const estimated = y(row.confirmed + row.estimated) - confirmed;
          return (
            <React.Fragment key={row.month}>
              <Rect x={x} y={height - y(row.revenue)} width={bar} height={y(row.revenue)} fill={colors.foreground} />
              <Rect x={x + bar} y={height - confirmed} width={bar} height={confirmed} fill={colors.foreground} fillOpacity={0.45} />
              <Rect x={x + bar} y={height - confirmed - estimated} width={bar} height={estimated} fill={colors.foreground} fillOpacity={0.2} />
            </React.Fragment>
          );
        })}
      </Svg>
      <View style={styles.axis}>
        <Text style={[styles.hint, muted]}>{shortMonth(rows[0].month)}</Text>
        <Text style={[styles.hint, muted]}>{shortMonth(rows[rows.length - 1].month)}</Text>
      </View>
      <View style={styles.legend}>
        {[
          { label: t("stats.money.revenue"), opacity: 1 },
          { label: t("stats.money.costs"), opacity: 0.45 },
          ...(hasEstimate ? [{ label: t("stats.money.estimatedCosts"), opacity: 0.2 }] : []),
        ].map(item => (
          <View key={item.label} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colors.foreground, opacity: item.opacity }]} />
            <Text style={[styles.hint, styles.flushHint, muted]}>{item.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

interface Figure { label: string; value: string; line: string; onPress?: () => void }

/** A period's headline figures, each with the plain line saying where it comes from. */
function Figures({ figures }: { figures: Figure[] }) {
  const { colors } = useAppTheme();
  const ink = { color: colors.foreground };
  const muted = { color: colors.mutedForeground };
  return (
    <>
      {figures.map((figure, index) => {
        const body = (
          <>
            <View style={styles.figureHead}>
              <Text style={[styles.label, muted]}>{figure.label}</Text>
              <Text style={[styles.figureValue, ink]}>{figure.value}</Text>
            </View>
            <Text style={[styles.hint, muted]}>{figure.line}</Text>
          </>
        );
        const divider = index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null;
        return figure.onPress ? (
          <Pressable key={figure.label} accessibilityRole="link" onPress={figure.onPress}
            style={({ pressed }) => [styles.figure, divider, pressed && { opacity: 0.85 }]}>
            {body}
          </Pressable>
        ) : (
          <View key={figure.label} style={[styles.figure, divider]}>{body}</View>
        );
      })}
    </>
  );
}

export default function FinanceSection({ days }: { days: number | null }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language?.split(/[-_]/)[0].toLowerCase() === "tr" ? "tr" : "en";
  const { colors } = useAppTheme();
  // The ledger behind a tapped line opens here, not on the website.
  const [ledgerFor, setLedgerFor] = useState<FinanceLedgerTarget | null>(null);
  const query = useQuery<FinanceStats>({
    queryKey: ["public-finance-stats", language],
    queryFn: async () => {
      const response = await fetch(language === "tr" ? `${endpoint}?lang=tr` : endpoint, { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error(`Finance stats request failed (${response.status})`);
      const body = await response.json();
      if (body?.ok !== true || !Array.isArray(body.days) || !Array.isArray(body.sources)) throw new Error("Unrecognised finance response");
      return body;
    },
    staleTime: 4 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  /** Live days and history days, split once per read. */
  const split = useMemo(() => {
    if (!query.data) return null;
    const historyIds = new Set(query.data.sources.filter(isHistorySource).map(source => source.id));
    const estimates = new Set(query.data.sources.filter(source => source.origin === "estimate").map(source => source.id));
    const live = query.data.days
      .filter(row => row.date > HISTORY_END)
      .map(row => ({ ...row, revenue: Object.fromEntries(Object.entries(row.revenue).filter(([id]) => !historyIds.has(id))) }));
    const history = query.data.days.filter(row => row.date <= HISTORY_END);
    const today = (query.data.fetchedAt ?? new Date().toISOString()).slice(0, 10);
    const month = today.slice(0, 7);
    return {
      historyIds,
      estimates,
      live,
      history,
      monthKey: month,
      today: totalsOf(live.filter(row => row.date === today)),
      month: totalsOf(live.filter(row => row.date.startsWith(month))),
      liveMonths: monthsOf(live, estimates).slice(-LIVE_MONTHS),
      historyMonths: monthsOf(history, estimates),
      historyTotals: totalsOf(history),
    };
  }, [query.data]);
  /** The range tabs drive the source breakdown, over live days only. */
  const view = useMemo(() => {
    if (!split) return null;
    return totalsOf(days == null ? split.live : split.live.slice(-days));
  }, [split, days]);
  if (!query.data || !split || !view) return null;
  const sources: Source[] = namedSources(query.data.sources, t).map(source => source.id === "operations_reinvestment" && source.label === "Estimated operations" ? { ...source, label: t("stats.money.estimatedOperations", { defaultValue: "Estimated operations" }) } : source);
  const labelOf = new Map(sources.map(source => [source.id, source.label] as const));
  const unavailable = sources.filter(source => source.status === "unavailable");
  const notes = new Set(query.data.notes ?? []);
  if (query.data.provenance?.expenseAllocation) notes.add(query.data.provenance.expenseAllocation);
  const openLedger = (source: string, tax = false) => setLedgerFor({ source, tax });
  const ink = { color: colors.foreground };
  const mutedInk = { color: colors.mutedForeground };
  const pressedSurface = { backgroundColor: colors.muted };

  /** "From Tokens bought by card, AI generations." — the sources behind a total, biggest first. */
  const fromLine = (totals: Map<string, number>) => t("stats.money.fromSources", {
    sources: [...totals.entries()]
      .filter(([, value]) => Math.abs(value) >= 0.005)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => labelOf.get(id) ?? id)
      .join(", "),
  });
  const hasEstimate = (totals: Map<string, number>) =>
    [...totals.entries()].some(([id, value]) => split.estimates.has(id) && value >= 0.005);
  const liveFigures = (totals: Totals): Figure[] => [
    {
      label: t("stats.money.revenue"),
      value: usd(totals.revenueTotal),
      line: Math.abs(totals.revenueTotal) >= 0.005 ? fromLine(totals.revenue) : t("stats.money.noRevenueYet"),
    },
    {
      label: t("stats.money.costs"),
      value: usd(totals.costTotal),
      line: totals.costTotal >= 0.005
        ? fromLine(totals.costs) + (hasEstimate(totals.costs) ? " " + t("stats.money.includesEstimates") : "")
        : t("stats.money.noCostsYet"),
    },
    { label: t("stats.money.covered"), value: covered(totals.revenueTotal, totals.costTotal), line: t("stats.money.coveredLine") },
  ];
  const years = { from: split.history[0]?.date.slice(0, 4) ?? HISTORY_LAST_YEAR, to: HISTORY_LAST_YEAR };
  const historySources = sources.filter(isHistorySource);
  const historyFigures: Figure[] = [
    { label: t("stats.money.revenue"), value: usd(split.historyTotals.revenueTotal), line: fromLine(split.historyTotals.revenue) },
    {
      label: t("stats.money.costs"),
      value: usd(split.historyTotals.costTotal),
      line: fromLine(split.historyTotals.costs) + (hasEstimate(split.historyTotals.costs) ? " " + t("stats.money.includesEstimates") : ""),
    },
  ];
  // What holders and stakers were paid reads as a reward for holding: not in the App Store build.
  if (!IS_APP_STORE_BUILD && query.data.taxSplit) {
    historyFigures.push({
      label: t("stats.money.profitShared"),
      value: usd(query.data.taxSplit.shared.usd),
      line: t("stats.taxSplit.see"),
      onPress: () => openLedger("bsc_holder_share", true),
    });
  }

  return (
    <>
      <PageSection title={t("stats.money.todayTitle")} action={<Text style={[styles.hint, styles.flushHint, mutedInk]}>{t("stats.money.today")}</Text>}>
        <Figures figures={liveFigures(split.today)} />
      </PageSection>
      <PageSection title={t("stats.money.monthTitle")} action={<Text style={[styles.hint, styles.flushHint, mutedInk]}>{t("stats.money.monthHint", { month: monthName(split.monthKey, i18n.language) })}</Text>}>
        <Figures figures={liveFigures(split.month)} />
      </PageSection>
      <PageSection title={t("stats.money.monthlyTitle")}>
        <MonthlyBars rows={split.liveMonths} />
        <Text style={[styles.note, mutedInk]}>{t("stats.money.monthlyNote", { months: split.liveMonths.length, to: HISTORY_LAST_YEAR })}</Text>
      </PageSection>
      {(["revenue", "cost"] as const).map(kind => <PageSection key={kind} title={t(kind === "revenue" ? "stats.money.inTitle" : "stats.money.outTitle")}>
        {sources.filter(source => source.kind === kind && !isHistorySource(source) && (source.id !== "operations_reinvestment" || view.costs.has(source.id))).map(source => <Pressable key={source.id} accessibilityRole={kind === "revenue" ? "link" : undefined} onPress={kind === "revenue" ? () => openLedger(source.id) : undefined} style={({ pressed }) => [styles.row, pressed && pressedSurface]}>
          <View style={styles.source}><Text style={[styles.sourceLabel, ink]}>{source.label}</Text><Text style={[styles.hint, mutedInk]}>{source.group === "infrastructure" ? t("stats.money.group.infrastructure") : ""}</Text></View>
          <Text style={[styles.value, ink]}>{source.status !== "unavailable" ? (source.status === "partial" ? "~" : "") + usd((kind === "revenue" ? view.revenue : view.costs).get(source.id) ?? 0) : t("stats.money.sourceUnavailable")}</Text>
        </Pressable>)}
      </PageSection>)}
      {[...notes].map(note => <Text key={note} style={[styles.note, styles.availabilityNote, mutedInk]}>{note}</Text>)}
      {unavailable.length > 0 && (
        <Text style={[styles.note, styles.availabilityNote, mutedInk]}>
          {t("stats.money.unavailable", { sources: unavailable.map(source => source.label).join(", ") })}
        </Text>
      )}

      {/* History: the original token years, kept apart from every live figure above. */}
      {split.history.length > 0 && (
        <>
          <PageSection title={t("stats.money.historyTitle", years)}>
            <Text style={[styles.note, styles.flushNote, mutedInk]}>{t("stats.money.historyIntro")}</Text>
            <Figures figures={historyFigures} />
            {!IS_APP_STORE_BUILD && <Text style={[styles.note, mutedInk]}>{t("stats.money.grossBnbSharingNote", { defaultValue: "Revenue includes BNB shared with holders and stakers. Those payments were distributed, not retained by Riftn." })}</Text>}
          </PageSection>
          <PageSection title={t("stats.money.historyChart", years)}>
            <MonthlyBars rows={split.historyMonths} />
            <Text style={[styles.note, mutedInk]}>{t("stats.money.historyNote")}</Text>
          </PageSection>
          {historySources.length > 0 && (
            <PageSection title={t("stats.money.inTitle")}>
              {historySources.map(source => <Pressable key={source.id} accessibilityRole="link" onPress={() => openLedger(source.id, source.id === "bsc_holder_share")} style={({ pressed }) => [styles.row, pressed && pressedSurface]}>
                <View style={styles.source}><Text style={[styles.sourceLabel, ink]}>{source.label}</Text></View>
                <Text style={[styles.value, ink]}>{usd(split.historyTotals.revenue.get(source.id) ?? 0)}</Text>
              </Pressable>)}
            </PageSection>
          )}
        </>
      )}
      <FinanceLedgerSheet target={ledgerFor} days={ledgerFor && split.historyIds.has(ledgerFor.source) ? null : days} onClose={() => setLedgerFor(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12 },
  figure: { paddingVertical: 10 },
  figureHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  figureValue: { fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  hint: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  flushHint: { marginTop: 0 },
  note: { fontSize: 13, lineHeight: 18, marginTop: 8 },
  flushNote: { marginTop: 0, marginBottom: 4 },
  availabilityNote: { marginHorizontal: 16 },
  axis: { flexDirection: "row", justifyContent: "space-between" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 8, gap: 12 },
  source: { flex: 1 },
  sourceLabel: { fontSize: 13 },
  value: { fontSize: 13 },
});
