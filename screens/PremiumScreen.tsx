/**
 * PremiumScreen
 * =============
 * Native port of the web Premium page (dehub.io/premium): the Riftn Extra,
 * Family and Extra Large memberships. Copy is the web's premium.* strings.
 *
 * Plans are paid from the Token balance, so they follow the same gate as every
 * other Token purchase (TOKEN_SPENDING_ENABLED). Where that is off, and until
 * the server puts Premium on sale, the screen only lists what each plan has.
 */
import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  LayoutAnimation,
  Platform,
  UIManager,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageSection } from "../components/page/PageKit";
import { ScreenNames } from "../navigation/ScreenNames";
import { PremiumInsights } from "../components/Premium/PremiumInsights";
import { PremiumMembership } from "../components/Premium/PremiumMembership";
import { PremiumPicker } from "../components/Premium/PremiumPicker";
import { useTokenTopUp } from "../components/Wallet/useTokenTopUp";
import { TOKEN_SPENDING_ENABLED } from "../config/storefront";
import { useAuthActions } from "../context/AuthContext";
import { usePremium } from "../hooks/usePremium";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const DEEP_DIVES: { icon: IconName; key: string }[] = [
  { icon: "Shield", key: "adFree" },
  { icon: "Eye", key: "people" },
  { icon: "Sparkles", key: "aiTokens" },
];

const FAQ_KEYS = ["whatIsAnAd", "howToPay", "changePlan", "sharing", "badgeHolder"];
/** Talks about how to pay, so it only shows where buying does. */
const PAYMENT_FAQ = "howToPay";

/** `adFree` → `premium.diveAdFreeTitle`, the web page's key scheme. */
function stem(prefix: string, key: string, suffix: string) {
  return `premium.${prefix}${key[0].toUpperCase()}${key.slice(1)}${suffix}`;
}

function FaqItem({ k }: { k: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((v) => !v);
  }, []);
  return (
    <View style={styles.faqItem}>
      <Pressable style={styles.faqHead} onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={styles.faqQ}>{t(stem("faq", k, "Q"))}</Text>
        <Icon name={open ? "ChevronUp" : "ChevronDown"} size={16} color="#A1A1AA" />
      </Pressable>
      {open && <Text style={styles.faqA}>{t(stem("faq", k, "A"))}</Text>}
    </View>
  );
}

export default function PremiumScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { me } = usePremium();
  const { requireAuth } = useAuthActions();
  const topUp = useTokenTopUp(() => {});

  // The wallet only exists in the signed-in navigator, so a guest signs in first.
  const openStaking = useCallback(() => {
    requireAuth(() => navigation.navigate(ScreenNames.Dpay, { initialTab: "stake" }));
  }, [navigation, requireAuth]);

  return (
    <View style={styles.root}>
      <ScreenHeader title={t("nav.premium")} icon="subscriptions" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET, paddingTop: 4 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={styles.hero}>
          <View style={styles.pill}>
            <Icon name="Sparkles" size={13} color="#D4D4D8" />
            <Text style={styles.pillText}>{t("premium.introducing")}</Text>
          </View>
          <Text style={styles.heroTitle}>{t("premium.heroLineOne")}</Text>
          <Text style={[styles.heroTitle, styles.heroTitleDim]}>{t("premium.heroLineTwo")}</Text>
          <Text style={styles.heroBlurb}>{t("premium.heroText")}</Text>
          {TOKEN_SPENDING_ENABLED && (
            <Text style={styles.heroStaker}>
              {t("premium.alreadyTopStaker")}{" "}
              <Text style={styles.link} onPress={openStaking}>
                {t("premium.itsOnUs")}
              </Text>
            </Text>
          )}
        </View>

        {me?.plan ? (
          <>
            <PremiumMembership me={me} />
            <PremiumInsights />
          </>
        ) : null}

        {/* Plans */}
        <PageSection title={t("premiumPlan.pick", { defaultValue: "Pick your Premium" })}>
          <PremiumPicker topUp={topUp} />
        </PageSection>

        {!TOKEN_SPENDING_ENABLED && <Text style={styles.notice}>{t("premium.notAvailableHere")}</Text>}

        {/* Deep dives */}
        <PageSection>
        <View style={styles.dives}>
          {DEEP_DIVES.map((d) => (
            <View key={d.key} style={styles.dive}>
              <View style={styles.diveIcon}>
                <Icon name={d.icon} size={22} color="#FFFFFF" />
              </View>
              <Text style={styles.diveTitle}>{t(stem("dive", d.key, "Title"))}</Text>
              <Text style={styles.diveBody}>{t(stem("dive", d.key, "Body"))}</Text>
            </View>
          ))}
        </View>
        </PageSection>

        {/* Staker reward — staking is itself a purchase flow, so it follows
            the App Store gate like the wallet does. */}
        {TOKEN_SPENDING_ENABLED && (
          <PageSection style={styles.center}>
            <View style={styles.stakerHead}>
              <Icon name="Crown" size={13} color="#A1A1AA" />
              <Text style={styles.stakerKicker}>{t("premium.stakerThankYou")}</Text>
            </View>
            <Text style={styles.stakerTitle}>{t("premium.stakeGetPremium")}</Text>
            <Text style={styles.stakerBlurb}>{t("premium.stakeText")}</Text>
            <KitButton
              style={styles.stakerCta}
              onPress={openStaking}
              label={t("premium.viewStakingTiers")}
            />
          </PageSection>
        )}

        {/* FAQ */}
        <PageSection title={t("premium.questions")}>
          {FAQ_KEYS.filter((k) => TOKEN_SPENDING_ENABLED || k !== PAYMENT_FAQ).map((k) => (
            <FaqItem key={k} k={k} />
          ))}
        </PageSection>

        <View style={styles.footer}>
          <Text style={styles.footerText}>{t("premium.footerNote")}</Text>
          <Text style={styles.footerText}>
            {t("premium.lookingForTokens")}{" "}
            <Text style={styles.link} onPress={() => navigation.navigate(ScreenNames.Pricing)}>
              {t("premium.seeTokens")}
            </Text>
          </Text>
        </View>
      </ScrollView>
      {topUp.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  hero: { alignItems: "center", paddingTop: 12, paddingBottom: 20, paddingHorizontal: 16 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    marginBottom: 14,
  },
  pillText: { color: "#D4D4D8", fontSize: 11 },
  heroTitle: { color: "#FFFFFF", fontSize: 34, fontWeight: "800", textAlign: "center", lineHeight: 38 },
  heroTitleDim: { color: "rgba(255,255,255,0.6)" },
  heroBlurb: { color: "#A1A1AA", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 12 },
  heroStaker: { color: "#71717A", fontSize: 12, textAlign: "center", marginTop: 12 },
  link: { color: "#D4D4D8", textDecorationLine: "underline" },
  center: { alignItems: "center" },
  stakerCta: { alignSelf: "stretch", marginTop: 18 },
  notice: { color: "#71717A", fontSize: 12, lineHeight: 17, textAlign: "center", marginTop: 8, marginBottom: 20, paddingHorizontal: 16 },
  dives: { gap: 22 },
  dive: { gap: 6 },
  diveIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    marginBottom: 4,
  },
  diveTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "700" },
  diveBody: { color: "#A1A1AA", fontSize: 13, lineHeight: 20 },
  stakerHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  stakerKicker: { color: "#A1A1AA", fontSize: 12 },
  stakerTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "700", textAlign: "center" },
  stakerBlurb: { color: "#A1A1AA", fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 8 },
  faqItem: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.10)",
  },
  faqHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14 },
  faqQ: { flex: 1, color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  faqA: { color: "#A1A1AA", fontSize: 13, lineHeight: 20, paddingBottom: 14 },
  footer: { marginTop: 20, gap: 8, alignItems: "center", paddingHorizontal: 16 },
  footerText: { color: "#71717A", fontSize: 12, textAlign: "center", lineHeight: 18 },
});
