/** A campaign's two versions side by side, and how the test stands. */
import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAbTestsReady, useUpdateCampaign, type AdCampaign, type AdCreative, type AdDailyStat } from "../../hooks/useAds";
import { AB_TEST_DAYS, abPair, abState, adTotals, ctrText } from "../../libs/adsManager";
import { formatCount } from "../../libs/format-count";
import { AdPicture, AdSwitchRow, adStyles } from "./AdsParts";
import { countWord } from '../../libs/count-word';

export function AbTestCard({ campaign, creatives, stats, showName }: {
  campaign: AdCampaign;
  creatives: readonly AdCreative[];
  stats: readonly AdDailyStat[];
  showName?: boolean;
}) {
  const { t } = useTranslation();
  const ready = useAbTestsReady();
  const update = useUpdateCampaign();
  const pair = abPair(creatives);
  if (!ready || !pair) return null;
  const state = abState(campaign, pair);
  const names = [t("ads.versionA"), t("ads.versionB")];
  const note = state.step === "running" ? t("ads.testDay", { day: state.day, days: AB_TEST_DAYS })
    : state.step === "won" ? t("ads.testWon", { version: names[state.winner] })
      : state.step === "waiting" ? t("ads.testWaiting") : t("ads.winnerHint");
  return (
    <View style={{ gap: 10 }}>
      <AdSwitchRow label={showName ? campaign.name : t("ads.testTwo")} value={state.step !== "off"} disabled={update.isPending}
        onChange={(ab_test) => update.mutate({ id: campaign.id, ab_test })} />
      <View style={adStyles.pair}>
        {pair.map((creative, index) => {
          const totals = adTotals(stats.filter((row) => row.creative_id === creative.id));
          const lost = state.step === "won" && state.winner !== index;
          const share = state.step === "off" ? "" : state.step === "won" ? (lost ? " · 0%" : " · 100%") : " · 50%";
          return (
            <View key={creative.id} style={[adStyles.half, { gap: 2, opacity: lost ? 0.6 : 1 }]}>
              <AdPicture creative={creative} wide />
              <Text style={[adStyles.label, { marginTop: 4 }]}>{names[index]}{share}</Text>
              <Text numberOfLines={1} style={adStyles.muted}>{creative.headline}</Text>
              <Text numberOfLines={1} style={adStyles.muted}>{formatCount(totals.views)} {countWord(t("ads.viewsWord"), totals.views)} · {ctrText(totals)}</Text>
            </View>
          );
        })}
      </View>
      <Text style={adStyles.muted}>{note}</Text>
    </View>
  );
}
