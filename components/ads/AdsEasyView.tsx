/** Ads Manager as it opens: how your ads did, one button, then your ads. */
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { useAbTestsReady, useAdAccount, type AdCampaign, type AdsData } from "../../hooks/useAds";
import { abPair, adTotals, daysLeft, sinceDay } from "../../libs/adsManager";
import { formatCount } from "../../libs/format-count";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { KitButton } from "../page/PageKit";
import { SHOW_GUTTER, SHOW_TILE_WIDE, ShowArtwork, ShowEmpty, ShowHeading, ShowHero, ShowHeroButton, ShowHeroText, ShowHeroTitle, ShowLine, ShowShelf, ShowTile } from "../page/Showroom";
import { PagePanel, TileBadge, tileStyles } from "../page/TileCard";
import { AD_CPM_USD } from "../../libs/adPlan";
import { AbTestCard } from "./AbTestCard";
import { AdBar, AdMoney, AdPicture, AdsFailed, adStyles } from "./AdsParts";
import { AdTopUpSheet } from "./AdTopUpSheet";
import type { PromoteDraft } from "./PromoteSheet";
import { countWord } from '../../libs/count-word';

const ORDER: AdCampaign["status"][] = ["active", "pending_review", "draft", "paused", "rejected", "completed"];

export function AdsEasyView({ data, onOpen, onPromote, onPrices }: { data: AdsData; onOpen: (id: string) => void; onPromote: (draft?: PromoteDraft) => void; onPrices: () => void }) {
  const { t } = useTranslation();
  const { data: account } = useAdAccount();
  const [adding, setAdding] = useState(false);
  const abReady = useAbTestsReady();
  const ads = data.campaigns.filter((campaign) => campaign.status !== "archived")
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  // The ad server skips an advertiser with nothing in their balance without a word.
  const stopped = !!account && Number(account.balance_usd) <= 0 && ads.some((campaign) => campaign.status === "active");
  const promote = TOKEN_SPENDING_ENABLED ? <ShowHeroButton label={t("ads.newAd")} onPress={() => onPromote()} /> : null;

  if (data.isLoading) return <PageContentSkeleton style={{ marginTop: 30 }} />;
  if (data.failed) return <AdsFailed retry={data.retry} />;
  if (!ads.length) {
    return <ShowEmpty object="megaphone" title={t("ads.startTitle")} body={t("ads.startBody", { amount: `$${AD_CPM_USD}` })} action={
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {promote}
        <ShowHeroButton quiet label={t("ads.seePrices")} onPress={onPrices} />
      </View>
    } />;
  }
  const rows = data.stats.filter((row) => ads.some((campaign) => campaign.id === row.campaign_id));
  const from = sinceDay(7);
  const week = adTotals(rows.filter((row) => row.day >= from));
  const totals = week.views ? week : adTotals(rows);
  const pictureOf = (campaign: AdCampaign) => data.creatives.find((creative) => creative.campaign_id === campaign.id);
  const picture = ads.map((campaign) => adImage(pictureOf(campaign))).find(Boolean);
  const tested = ads.filter((campaign) => abReady && campaign.ab_test && abPair(data.creatives.filter((creative) => creative.campaign_id === campaign.id)));
  return (
    <View style={{ gap: 20 }}>
      <ShowHero
        label={t("nav.ads")}
        slides={[{
          id: "week",
          picture: picture ? { uri: picture } : undefined,
          cover: <ShowArtwork art="11" />,
          content: (
            <>
              {totals.views ? <ShowHeroText>{week.views ? t("ads.thisWeek") : t("ads.soFar")}</ShowHeroText> : null}
              <ShowHeroTitle>{totals.views ? t("ads.heroViews", { views: formatCount(totals.views) }) : t("ads.startTitle")}</ShowHeroTitle>
              {totals.views ? (
                <View style={[adStyles.inline, { gap: 5 }]}>
                  <ShowHeroText>{`${t("ads.clicks")} ${formatCount(totals.clicks)} · ${t("ads.spentTile")}`}</ShowHeroText>
                  <AdMoney value={totals.spend} size={14} />
                </View>
              ) : null}
              {promote}
            </>
          ),
        }]}
      />
      <ShowLine action={TOKEN_SPENDING_ENABLED ? <KitButton variant={stopped ? "primary" : "quiet"} label={t("ads.addMoney")} onPress={() => setAdding(true)} /> : null}>
        <View style={[adStyles.inline, { gap: 10 }]}>
          <Text style={styles.balance}>{t("ads.adsBalance")}</Text>
          <AdMoney value={account?.balance_usd} size={18} bold />
        </View>
        {stopped ? <Text style={[adStyles.muted, { marginTop: 2 }]}>{`${t("ads.stoppedTitle")}. ${t("ads.stoppedBody")}`}</Text> : null}
      </ShowLine>
      <ShowShelf title={t("ads.yourAds")}>
        {ads.map((campaign) => {
          const left = campaign.status === "active" ? daysLeft(campaign) : null;
          const { views } = adTotals(data.stats.filter((row) => row.campaign_id === campaign.id));
          return (
            <ShowTile
              key={campaign.id}
              wide
              width={SHOW_TILE_WIDE}
              label={campaign.name}
              onPress={() => (campaign.status === "draft" && TOKEN_SPENDING_ENABLED ? onPromote({ campaign, creative: pictureOf(campaign) }) : onOpen(campaign.id))}
              art={<><AdPicture creative={pictureOf(campaign)} fill /><TileBadge label={t(`ads.statuses.${campaign.status}`)} /></>}
            >
              <Text style={tileStyles.title} numberOfLines={1}>{campaign.name}</Text>
              <Text style={adStyles.muted} numberOfLines={1}>
                {campaign.status === "draft" && TOKEN_SPENDING_ENABLED ? t("ads.draftNext") : `${formatCount(views)} ${countWord(t("ads.viewsWord"), views)}${left !== null ? `, ${t("ads.daysLeft", { count: left })}` : ""}`}
              </Text>
              {campaign.status === "rejected" && campaign.review_note ? <Text style={adStyles.muted}>{campaign.review_note}</Text> : null}
              <AdBar style={{ marginTop: 6 }} part={Number(campaign.spent_usd) / Math.max(Number(campaign.total_budget_usd), 0.01)} />
            </ShowTile>
          );
        })}
      </ShowShelf>
      {tested.length ? <ShowHeading style={{ paddingHorizontal: SHOW_GUTTER }}>{t("ads.tabTests")}</ShowHeading> : null}
      {tested.map((campaign) => (
        <PagePanel key={campaign.id}>
          <AbTestCard showName campaign={campaign} creatives={data.creatives.filter((creative) => creative.campaign_id === campaign.id)} stats={data.stats.filter((row) => row.campaign_id === campaign.id)} />
        </PagePanel>
      ))}
      <Text style={[adStyles.muted, { paddingHorizontal: SHOW_GUTTER }]}>{t("ads.flatHint", { amount: `$${AD_CPM_USD}` })}</Text>
      <AdTopUpSheet visible={adding} onClose={() => setAdding(false)} />
    </View>
  );
}

const adImage = (creative?: AdsData["creatives"][number]) => (creative?.kind === "video" ? creative.thumbnail_url : creative?.media_url) || undefined;

const styles = StyleSheet.create({
  balance: { color: "#FFFFFF", fontSize: 15, lineHeight: 20, fontWeight: "600" },
});
