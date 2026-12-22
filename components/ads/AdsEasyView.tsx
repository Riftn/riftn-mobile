/** Ads Manager as it opens: your ads and one button. */
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { useAdAccount, type AdCampaign, type AdsData } from "../../hooks/useAds";
import { adTotals, daysLeft } from "../../libs/adsManager";
import { formatCount } from "../../libs/format-count";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { KitButton, PageEmpty, PageSection } from "../page/PageKit";
import { AbTestCard } from "./AbTestCard";
import { AdBar, AdMoney, AdPicture, AdsFailed, adStyles } from "./AdsParts";
import { AdTopUpSheet } from "./AdTopUpSheet";

const ORDER: AdCampaign["status"][] = ["active", "pending_review", "draft", "paused", "rejected", "completed"];

export function AdsEasyView({ data, onOpen, onPromote }: { data: AdsData; onOpen: (id: string) => void; onPromote: () => void }) {
  const { t } = useTranslation();
  const { data: account } = useAdAccount();
  const [adding, setAdding] = useState(false);
  const ads = data.campaigns.filter((campaign) => campaign.status !== "archived")
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  // The ad server skips an advertiser with nothing in their balance without a word.
  const stopped = !!account && Number(account.balance_usd) <= 0 && ads.some((campaign) => campaign.status === "active");
  const promote = TOKEN_SPENDING_ENABLED ? <KitButton label={t("ads.promotePost")} onPress={onPromote} /> : undefined;

  if (data.isLoading) return <PageContentSkeleton style={{ marginTop: 30 }} />;
  if (data.failed) return <AdsFailed retry={data.retry} />;
  if (!ads.length) {
    return <PageSection><PageEmpty icon="ads" title={t("ads.emptyTitle")} body={t("ads.emptyBody")} action={promote} /></PageSection>;
  }
  return (
    <>
      {stopped ? (
        <PageSection>
          <Text style={adStyles.strong}>{t("ads.stoppedTitle")}</Text>
          <Text style={[adStyles.muted, { marginBottom: 12 }]}>{t("ads.stoppedBody")}</Text>
          <KitButton label={t("ads.addToBalance")} onPress={() => setAdding(true)} />
        </PageSection>
      ) : null}
      {ads.map((campaign) => {
        const creatives = data.creatives.filter((creative) => creative.campaign_id === campaign.id);
        const stats = data.stats.filter((row) => row.campaign_id === campaign.id);
        const left = campaign.status === "active" ? daysLeft(campaign) : null;
        return (
          <PageSection key={campaign.id}>
            <Pressable accessibilityRole="button" accessibilityLabel={campaign.name} onPress={() => onOpen(campaign.id)}>
              <View style={{ gap: 12 }}>
                <View style={adStyles.row}>
                  <AdPicture creative={creatives[0]} />
                  <View style={adStyles.half}>
                    <Text style={adStyles.strong} numberOfLines={2}>{campaign.name}</Text>
                    <Text style={adStyles.muted}>{t(`ads.statuses.${campaign.status}`)}{left !== null ? ` · ${t("ads.daysLeft", { count: left })}` : ""}</Text>
                  </View>
                </View>
                <View style={adStyles.between}>
                  <Text style={adStyles.muted}><Text style={adStyles.strong}>{formatCount(adTotals(stats).views)}</Text> {t("ads.viewsWord")}</Text>
                  <View style={adStyles.inline}><AdMoney value={campaign.spent_usd} bold /><Text style={adStyles.muted}>{t("ads.spentWord")}</Text></View>
                </View>
                <AdBar part={Number(campaign.spent_usd) / Math.max(Number(campaign.total_budget_usd), 0.01)} />
                {campaign.status === "rejected" && campaign.review_note ? <Text style={adStyles.muted}>{campaign.review_note}</Text> : null}
              </View>
            </Pressable>
            {campaign.ab_test ? <View style={{ marginTop: 16 }}><AbTestCard campaign={campaign} creatives={creatives} stats={stats} /></View> : null}
          </PageSection>
        );
      })}
      <View style={styles.foot}>
        {promote}
        <Text style={adStyles.muted}>{t("ads.easyHint")}</Text>
        <View style={adStyles.between}>
          <View style={adStyles.inline}><Text style={adStyles.muted}>{t("ads.adsBalance")}</Text><AdMoney value={account?.balance_usd} bold /></View>
          {TOKEN_SPENDING_ENABLED ? <KitButton fit variant="quiet" label={t("ads.addMoney")} onPress={() => setAdding(true)} /> : null}
        </View>
      </View>
      <AdTopUpSheet visible={adding} onClose={() => setAdding(false)} />
    </>
  );
}

const styles = StyleSheet.create({ foot: { paddingHorizontal: 12, paddingTop: 12, gap: 12 } });
