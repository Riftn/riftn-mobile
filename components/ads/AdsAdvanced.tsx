/** Ads Manager with everything on: numbers, a chart and a list per level. */
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { tierLabel, useAbTestsReady, type AdDailyStat, type AdsData, type AdTargeting } from "../../hooks/useAds";
import { SUPPORTED_LANGUAGES } from "../../i18n";
import { TOKENS_PER_USD, abPair, abState, adTotals, ctrText, perDay, reportCsv, sinceDay, type AdTotals } from "../../libs/adsManager";
import { useAdPayWith } from "../../libs/adsPrefs";
import { appLocale } from "../../libs/date.util";
import { formatCount } from "../../libs/format-count";
import { saveReport } from "../../libs/saveReport";
import { toastError, toastSuccess } from "../../libs/toast";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { KitButton, PageSection, useKitColors } from "../page/PageKit";
import { ShowEmpty, ShowHeroButton } from "../page/Showroom";
import { ChipRow, MarketChip } from "../NftMarket/MarketChips";
import { PagePanel } from "../page/TileCard";
import { AbTestCard } from "./AbTestCard";
import { AdMoney, AdPicture, AdsFailed, adStyles, usd } from "./AdsParts";
import { AdTrend } from "./AdTrend";

export type AdsLevel = "campaigns" | "sets" | "ads" | "tests";
type Metric = "spend" | "views" | "clicks";
type Range = "7" | "30" | "all";

const RANGES = [{ id: "7", label: "ads.range7" }, { id: "30", label: "ads.range30" }, { id: "all", label: "ads.rangeAll" }] as const;

const metricOf: Record<Metric, (row: AdDailyStat) => number> = {
  spend: (row) => Number(row.spend_usd), views: (row) => row.impressions, clicks: (row) => row.clicks,
};

export const languageName = (code: string) => SUPPORTED_LANGUAGES.find((language) => language.code === code)?.nativeName ?? code;

/** Who a campaign is for, in a few words. */
export function whoSees(t: TFunction, targeting: AdTargeting | null | undefined): string {
  const parts = [
    ...(targeting?.tiers ?? []).map(tierLabel),
    ...(targeting?.languages ?? []).map(languageName),
    ...(targeting?.categories ?? []).map((category) => `#${category}`),
  ];
  return parts.join(", ") || t("ads.everyone");
}

export const adDate = (value: string) => new Date(value).toLocaleDateString(appLocale(), { day: "numeric", month: "short" });

export function AdsAdvanced({ level, data, onOpen, onNew }: { level: AdsLevel; data: AdsData; onOpen: (id: string) => void; onNew: () => void }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [payWith, setPayWith] = useAdPayWith();
  const [range, setRange] = useState<Range>("7");
  const [metric, setMetric] = useState<Metric>("views");
  const [saving, setSaving] = useState(false);
  const abReady = useAbTestsReady();
  const { campaigns, creatives, stats } = data;

  const shown = useMemo(() => {
    const from = range === "all" ? "" : sinceDay(Number(range));
    return stats.filter((row) => row.day >= from);
  }, [stats, range]);
  const days = useMemo(() => {
    if (range !== "all") return Number(range);
    const first = stats.reduce((day, row) => (row.day < day ? row.day : day), sinceDay(7));
    return Math.max(7, Math.round((Date.parse(sinceDay(1)) - Date.parse(first)) / 86_400_000) + 1);
  }, [stats, range]);

  if (data.isLoading) return <PageContentSkeleton style={{ marginTop: 30 }} />;
  if (data.failed) return <AdsFailed retry={data.retry} />;
  if (!campaigns.length) {
    return <ShowEmpty object="megaphone" title={t("ads.noCampaigns")} action={<ShowHeroButton label={t("ads.newCampaign")} onPress={onNew} />} />;
  }

  if (level === "tests") {
    const tests = campaigns.flatMap((campaign) => {
      const pair = abPair(creatives.filter((creative) => creative.campaign_id === campaign.id));
      return pair ? [{ campaign, pair }] : [];
    });
    if (!abReady || !tests.length) {
      return <ShowEmpty small object="star" title={t("ads.noTests")} body={abReady ? t("ads.noTestsBody") : t("ads.testsSoon")} />;
    }
    return (
      <>
        {tests.map(({ campaign, pair }) => {
          const rows = stats.filter((row) => row.campaign_id === campaign.id);
          const views = (id: string) => perDay(rows.filter((row) => row.creative_id === id), 7, metricOf.views);
          const first = views(pair[0].id);
          return (
            <PagePanel key={campaign.id}>
              <AbTestCard showName campaign={campaign} creatives={pair} stats={rows} />
              {abState(campaign, pair).step !== "off" ? (
                <View style={{ marginTop: 16, gap: 6 }}>
                  <AdTrend days={first.map((point) => point.day)} values={first.map((point) => point.value)} others={views(pair[1].id).map((point) => point.value)} />
                  <Text style={adStyles.muted}>{t("ads.trendKey")}</Text>
                </View>
              ) : null}
            </PagePanel>
          );
        })}
      </>
    );
  }

  const totals = adTotals(shown);
  const money = (value: number) => (payWith === "tokens" ? formatCount(Math.round(value * TOKENS_PER_USD)) : usd(value));
  const names: Record<Metric, string> = { spend: t("ads.spentTile"), views: t("ads.viewsTile"), clicks: t("ads.clicks") };
  const points = perDay(shown, days, metricOf[metric]);
  const download = async () => {
    setSaving(true);
    try {
      if (await saveReport(`riftn-ads-${sinceDay(1)}`, reportCsv(campaigns, creatives, shown))) toastSuccess(t("ads.reportSaved"));
    } catch (error) {
      toastError(error, t("ads.loadFailed"));
    } finally {
      setSaving(false);
    }
  };
  const cell = (label: string, value: React.ReactNode) => (
    <View key={label} style={adStyles.half}>
      <Text style={styles.small} numberOfLines={1}>{label}</Text>
      {typeof value === "string" ? <Text style={styles.value}>{value}</Text> : value}
    </View>
  );
  const numbers = (sum: AdTotals) => [
    cell(names.spend, <AdMoney value={sum.spend} />), cell(names.views, formatCount(sum.views)), cell(t("ads.ctr"), ctrText(sum)),
  ];
  const nameOf = (id: string) => campaigns.find((row) => row.id === id)?.name ?? "";
  const line = (key: string, id: string, title: string, note: string, cells: React.ReactNode, picture: React.ReactNode, first: boolean) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={title} onPress={() => onOpen(id)}>
      <View style={[styles.line, { borderTopColor: c.hairline }, first && { borderTopWidth: 0 }]}>
        <View style={adStyles.row}>
          {picture}
          <View style={adStyles.half}>
            <Text style={adStyles.strong} numberOfLines={1}>{title}</Text>
            <Text style={adStyles.muted} numberOfLines={1}>{note}</Text>
          </View>
        </View>
        <View style={adStyles.pair}>{cells}</View>
      </View>
    </Pressable>
  );

  return (
    <>
      <View style={styles.controls}>
        <ChipRow label={t("ads.period")}>
          {RANGES.map(({ id, label }) => <MarketChip key={id} label={t(label)} on={range === id} onPress={() => setRange(id)} />)}
          <View style={[styles.divider, { backgroundColor: c.hairline }]} />
          <MarketChip label={t("ads.tokensWord")} on={payWith === "tokens"} onPress={() => setPayWith("tokens")} />
          <MarketChip label="$" on={payWith === "usd"} onPress={() => setPayWith("usd")} />
        </ChipRow>
      </View>
      <PagePanel flush>
        <View style={{ flexDirection: "row" }}>
          {(["spend", "views", "clicks"] as const).map((id, index) => (
            <Pressable key={id} style={adStyles.half} accessibilityRole="button" accessibilityState={{ selected: metric === id }} onPress={() => setMetric(id)}>
              <View style={[styles.tile, index > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.hairline }]}>
                {metric === id ? <View style={styles.picked} /> : null}
                <Text style={styles.small}>{names[id]}</Text>
                {id === "spend" ? <AdMoney value={totals.spend} size={18} bold /> : <Text style={styles.big}>{formatCount(totals[id])}</Text>}
              </View>
            </Pressable>
          ))}
        </View>
      </PagePanel>
      <PagePanel>
        <AdTrend fill days={points.map((point) => point.day)} values={points.map((point) => point.value)} format={metric === "spend" ? money : formatCount} />
      </PagePanel>
      <PagePanel flush>
        {level === "ads" ? creatives.map((creative, index) => line(
          creative.id, creative.campaign_id, creative.headline || nameOf(creative.campaign_id), nameOf(creative.campaign_id),
          numbers(adTotals(shown.filter((row) => row.creative_id === creative.id))), <AdPicture creative={creative} />, index === 0,
        )) : campaigns.map((campaign, index) => {
          const note = `${t(`ads.statuses.${campaign.status}`)}${campaign.ab_test ? ` · ${t("ads.abTest")}` : ""}`;
          return line(campaign.id, campaign.id, campaign.name, note, level === "campaigns"
            ? numbers(adTotals(shown.filter((row) => row.campaign_id === campaign.id)))
            : [
              cell(t("ads.whoSees"), whoSees(t, campaign.targeting)),
              cell(t("ads.dailyCap"), <View><AdMoney value={campaign.daily_budget_usd} /><Text style={styles.small}>{t("ads.perPerson", { amount: campaign.frequency_cap })}</Text></View>),
              cell(t("ads.schedule"), `${adDate(campaign.start_at)}${campaign.end_at ? ` - ${adDate(campaign.end_at)}` : ""}`),
            ], <AdPicture creative={creatives.find((creative) => creative.campaign_id === campaign.id)} />, index === 0);
        })}
      </PagePanel>
      <View style={styles.inset}>
        <KitButton variant="quiet" label={t("ads.downloadReport")} disabled={saving || !shown.length} onPress={() => void download()} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: 16 },
  controls: { paddingHorizontal: 16, paddingBottom: 12 },
  divider: { width: 1, height: 20 },
  picked: { position: "absolute", top: 0, left: 0, right: 0, height: 2, backgroundColor: "#FFFFFF" },
  tile: { paddingHorizontal: 14, paddingVertical: 12, gap: 4 },
  small: { color: "#D4D4D8", fontSize: 12, lineHeight: 16 },
  value: { color: "#FFFFFF", fontSize: 13, lineHeight: 18, fontWeight: "500" },
  big: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  line: { paddingHorizontal: 14, paddingVertical: 12, gap: 10, borderTopWidth: 1 },
});
