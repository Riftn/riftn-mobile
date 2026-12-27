/**
 * Ads Manager (web twin: AdsPage, /app/ads). Opens simple: your running ads and
 * one New ad button. The Advanced switch adds campaigns, ad sets, ads, A/B
 * tests, feedback and billing, and stays on once someone turns it on.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { AdDashboard } from "../components/Advertising/AdDashboard";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import ScreenHeader from "../components/ScreenHeader";
import { AdsAdvanced, type AdsLevel } from "../components/ads/AdsAdvanced";
import { AdsBilling } from "../components/ads/AdsBilling";
import { AdsEasyView } from "../components/ads/AdsEasyView";
import { adStyles } from "../components/ads/AdsParts";
import { CampaignSheet } from "../components/ads/CampaignSheet";
import { NewCampaignSheet } from "../components/ads/NewCampaignSheet";
import { PromoteSheet, type PromoteDraft } from "../components/ads/PromoteSheet";
import { KitButton, useKitColors } from "../components/page/PageKit";
import CustomSwitch from "../components/ui/CustomSwitch";
import { GlowTabs } from "../components/ui/GlowTabs";
import Icon from "../components/ui/Icon";
import { TOKEN_SPENDING_ENABLED } from "../config/storefront";
import { useAuthState } from "../context/AuthContext";
import { useAdRevenue, useAdsData } from "../hooks/useAds";
import { useGateToHome } from "../hooks/useGateToHome";
import { budgetUsd } from "../libs/adPlan";
import { useAdsMode } from "../libs/adsPrefs";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackScreenProps } from "../navigation/types";
import { theme } from "../theme";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

type Tab = AdsLevel | "feedback" | "billing";

export default function AdsScreen({ navigation, route }: AppStackScreenProps<ScreenNames.Ads>) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isSignedIn, needsUsername } = useAuthState();
  const allowed = isSignedIn && !needsUsername;
  useGateToHome(allowed);

  const [mode, setMode] = useAdsMode();
  const advanced = mode === "advanced";
  const [tab, setTab] = useState<Tab>("campaigns");
  const [creating, setCreating] = useState(false);
  const [promoting, setPromoting] = useState(false);
  // The sheet keeps its draft while it slides away too.
  const [draft, setDraft] = useState<PromoteDraft>();
  const [budget, setBudget] = useState<number>();
  const promote = useCallback((from?: PromoteDraft, usd?: number) => { setDraft(from); setBudget(usd); setPromoting(true); }, []);
  // The sheet keeps its campaign while it slides away.
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState(false);
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const data = useAdsData();
  const revenue = useAdRevenue();
  const queryClient = useQueryClient();
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ads"] }),
        queryClient.invalidateQueries({ queryKey: ["private-ad-feedback"] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);
  const open = useCallback((id: string) => { setOpenId(id); setDetail(true); }, []);

  // A budget picked on the Advertise page opens the ad maker with it filled in.
  const focused = useIsFocused();
  const planned = budgetUsd(route.params?.budget);
  useEffect(() => {
    if (!planned || !focused || !allowed) return;
    if (TOKEN_SPENDING_ENABLED) promote(undefined, planned);
    navigation.setParams({ budget: undefined });
  }, [planned, focused, allowed, navigation, promote]);

  const tabs: { id: Tab; label: string }[] = [
    { id: "campaigns", label: t("ads.tabs.campaigns") }, { id: "sets", label: t("ads.tabSets") }, { id: "ads", label: t("ads.tabAds") },
    { id: "tests", label: t("ads.tabTests") }, { id: "feedback", label: t("ads.tabFeedback") }, { id: "billing", label: t("ads.tabs.billing") },
  ];

  const { scroller } = useKitColors();
  const modeSwitch = (
    <>
      <Text style={adStyles.label}>{t("ads.advanced")}</Text>
      <CustomSwitch value={advanced} onValueChange={(on) => setMode(on ? "advanced" : "easy")} accessibilityLabel={t("ads.advanced")} />
    </>
  );

  const openPrices = () => navigation.navigate(ScreenNames.Advertise);

  return (
    <View style={styles.root}>
      <ScreenHeader
        appearance="plain"
        title={t("nav.ads")}
        icon="ads"
        rightContent={
          <View style={adStyles.inline}>
            {scroller ? null : modeSwitch}
            {advanced || TOKEN_SPENDING_ENABLED ? (
              <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel={advanced ? t("ads.newCampaign") : t("ads.newAd")} onPress={() => (advanced ? setCreating(true) : promote())}>
                <Icon name="Plus" size={22} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>
        }
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={theme.colors.accent} />}
      >
        {advanced ? <View style={styles.tabs}><GlowTabs value={tab} onChange={setTab} tabs={tabs} /></View> : null}
        {/* Scroller keeps its title in the middle, so the switch moves down here. */}
        {scroller ? <View style={[adStyles.between, styles.mode]}>{modeSwitch}</View> : null}
        {!advanced ? <AdsEasyView data={data} onOpen={open} onPromote={promote} onPrices={openPrices} />
          : tab === "feedback" ? <AdDashboard campaign={feedbackFor} select={setFeedbackFor} />
            : tab === "billing" ? <AdsBilling />
              : <AdsAdvanced level={tab} data={data} onOpen={open} onNew={() => setCreating(true)} />}
        {(advanced ? tab === "billing" : data.campaigns.some((campaign) => campaign.status !== "archived") || !!revenue.data) ? (
          <View style={[styles.inset, { gap: 12 }]}>
            {revenue.data ? <Text style={adStyles.muted}>{t("creatorSupport.revenue", { amount: revenue.data.toFixed(4) })}</Text> : null}
            <KitButton variant="quiet" label={t("ads.seePrices")} onPress={openPrices} />
          </View>
        ) : null}
      </ScrollView>
      <PromoteSheet visible={promoting} draft={draft} budget={budget} onClose={() => setPromoting(false)} />
      <CampaignSheet visible={detail} campaign={data.campaigns.find((campaign) => campaign.id === openId)} data={data} onClose={() => setDetail(false)} />
      <NewCampaignSheet visible={creating} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); open(id); }} />
      <DeHubRefreshMark refreshing={refreshing} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  inset: { paddingHorizontal: 16, paddingVertical: 12 },
  mode: { paddingHorizontal: 16, paddingBottom: 12 },
  tabs: { paddingHorizontal: 16, paddingBottom: 6 },
});
