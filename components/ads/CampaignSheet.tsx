/** One campaign: its numbers, what you can do with it, and its ads. */
import React, { useState } from "react";
import { Alert, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAdAccount, useCreateCreative, useDeleteCampaign, useUpdateCampaign, type AdCampaign, type AdsData, type CampaignStatus } from "../../hooks/useAds";
import { AD_CPM_USD, adLink } from "../../libs/adPlan";
import { adTotals, ctrText, stillOwed, type AdArt } from "../../libs/adsManager";
import { formatCount } from "../../libs/format-count";
import { KitButton } from "../page/PageKit";
import { AbTestCard } from "./AbTestCard";
import { adDate, whoSees } from "./AdsAdvanced";
import { AdPay } from "./AdPay";
import { shapeOf } from "../../libs/adShapes";
import { AdSizes } from "./AdSizes";
import { AdBar, AdField, AdMoney, AdPicture, AdSheet, adStyles } from "./AdsParts";
import { useAdPicture } from "./useAdPicture";

export function CampaignSheet({ visible, campaign, data, onClose }: { visible: boolean; campaign: AdCampaign | undefined; data: AdsData; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const { t } = useTranslation();
  return (
    <AdSheet visible={visible && !!campaign} onClose={onClose} locked={busy} title={campaign?.name ?? ""} subtitle={campaign ? t(`ads.statuses.${campaign.status}`) : undefined}>
      {campaign ? <Detail key={campaign.id} campaign={campaign} data={data} onClose={onClose} onBusy={setBusy} /> : null}
    </AdSheet>
  );
}

function Detail({ campaign, data, onClose, onBusy }: { campaign: AdCampaign; data: AdsData; onClose: () => void; onBusy: (busy: boolean) => void }) {
  const { t } = useTranslation();
  const { data: account } = useAdAccount();
  const update = useUpdateCampaign();
  const remove = useDeleteCampaign();
  const [next, setNext] = useState<CampaignStatus | null>(null);
  const creatives = data.creatives.filter((creative) => creative.campaign_id === campaign.id);
  const [adding, setAdding] = useState(!creatives.length);
  const stats = data.stats.filter((row) => row.campaign_id === campaign.id);
  const totals = adTotals(stats);
  const working = update.isPending || remove.isPending;

  const setStatus = (status: CampaignStatus) => update.mutate({ id: campaign.id, status });
  // The ad server skips an empty balance, so paying comes before going live.
  const start = (status: CampaignStatus) => (Number(account?.balance_usd ?? 0) > 0 ? setStatus(status) : setNext(status));
  const confirmDelete = () => Alert.alert(campaign.name, undefined, [
    { text: t("common.delete"), style: "destructive", onPress: () => remove.mutate(campaign.id, { onSuccess: onClose }) },
    { text: t("common.cancel"), style: "cancel" },
  ]);

  if (next) {
    return <AdPay need={stillOwed(campaign, Number(account?.balance_usd ?? 0))} onBusy={onBusy}
      onPaid={() => { setStatus(next); setNext(null); }} onLater={() => setNext(null)} />;
  }
  const review = campaign.status === "draft" || campaign.status === "rejected";
  const row = (label: string, value: React.ReactNode) => (
    <View style={adStyles.between}>
      <Text style={adStyles.muted}>{label}</Text>
      {typeof value === "string" ? <Text style={[adStyles.strong, { flexShrink: 1, textAlign: "right" }]}>{value}</Text> : value}
    </View>
  );
  return (
    <View style={adStyles.form}>
      {campaign.status === "rejected" && campaign.review_note ? <Text style={adStyles.muted}>{campaign.review_note}</Text> : null}
      <View style={{ gap: 8 }}>
        {row(t("ads.spentTile"), <View style={adStyles.inline}><AdMoney value={campaign.spent_usd} bold /><Text style={adStyles.muted}>/</Text><AdMoney value={campaign.total_budget_usd} /></View>)}
        <AdBar part={Number(campaign.spent_usd) / Math.max(Number(campaign.total_budget_usd), 0.01)} />
        {row(t("ads.viewsTile"), formatCount(totals.views))}
        {row(t("ads.clicks"), `${formatCount(totals.clicks)} · ${ctrText(totals)}`)}
        {row(t("ads.dailyCap"), <AdMoney value={campaign.daily_budget_usd} bold />)}
        {row(t("ads.whoSees"), whoSees(t, campaign.targeting))}
        {row(t("ads.schedule"), `${adDate(campaign.start_at)}${campaign.end_at ? ` - ${adDate(campaign.end_at)}` : ""}`)}
      </View>
      <AbTestCard campaign={campaign} creatives={creatives} stats={stats} />
      {creatives.map((creative) => (
        <View key={creative.id} style={adStyles.row}>
          <AdPicture creative={creative} />
          <View style={adStyles.half}>
            <Text style={adStyles.strong} numberOfLines={2}>{creative.headline || creative.cta_url || campaign.name}</Text>
            {creative.status === "rejected" && creative.review_note ? <Text style={adStyles.muted}>{creative.review_note}</Text> : null}
          </View>
        </View>
      ))}
      {adding ? <AddAd campaign={campaign} onDone={() => setAdding(false)} />
        : <KitButton variant="quiet" label={t("ads.addAd")} onPress={() => setAdding(true)} />}
      {review && !creatives.length ? <Text style={adStyles.muted}>{t("ads.needsAd")}</Text> : null}
      {review ? <Text style={adStyles.muted}>{t("ads.reviewNote", { amount: `$${AD_CPM_USD}` })}</Text> : null}
      {review ? <KitButton label={t("ads.submitForReview")} disabled={working || !creatives.length} onPress={() => start("pending_review")} /> : null}
      {campaign.status === "active" ? <KitButton variant="quiet" label={t("ads.pause")} disabled={working} onPress={() => setStatus("paused")} /> : null}
      {campaign.status === "paused" ? <KitButton label={t("ads.resume")} disabled={working} onPress={() => start("active")} /> : null}
      <KitButton variant="quiet" label={t("common.delete")} disabled={working} onPress={confirmDelete} />
    </View>
  );
}

function AddAd({ campaign, onDone }: { campaign: AdCampaign; onDone: () => void }) {
  const { t } = useTranslation();
  const [headline, setHeadline] = useState("");
  const [link, setLink] = useState(campaign.cta_url ?? "");
  const [art, setArt] = useState<AdArt | null>(null);
  const { pick, uploading, editor, cropTo } = useAdPicture(setArt);
  const create = useCreateCreative();
  const [tried, setTried] = useState(false);
  const url = adLink(link);
  const noWords = !art && !headline.trim();
  const add = () => {
    if (noWords || !url) { setTried(true); return; }
    create.mutate({
      campaign_id: campaign.id, ...(art ?? { kind: "text" as const, media_url: null }), headline: headline.trim(), cta_url: url,
    }, { onSuccess: onDone });
  };
  return (
    <View style={adStyles.form}>
      {art ? <AdPicture creative={art} wide /> : null}
      <AdSizes value={shapeOf(art?.width, art?.height)} disabled={uploading} onPick={cropTo} />
      {art ? null : <Text style={adStyles.muted}>{t("ads.sizesHint")}</Text>}
      <KitButton variant="quiet" label={uploading ? t("ads.uploading") : art ? t("ads.changeArt") : t("ads.addArt")} disabled={uploading} onPress={pick} />
      <AdField label={art ? t("ads.adWordsOptional") : t("ads.adWords")} value={headline} maxLength={90} onChangeText={setHeadline} error={tried && noWords && t("ads.needHeadline")} />
      <AdField label={t("ads.linkField")} value={link} placeholder="https://" autoCapitalize="none" keyboardType="url" onChangeText={setLink} error={tried && !url && (url === null ? t("ads.needLink") : t("ads.badLink"))} />
      <KitButton label={t("ads.addAd")} disabled={uploading || create.isPending} onPress={add} />
      {editor}
    </View>
  );
}
