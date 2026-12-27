/**
 * PricingScreen
 * =============
 * Native port of the web Pricing page: what an amount of Tokens makes in
 * Creator Studio. Nothing here is a subscription; the button opens the Token
 * store, so it follows the same gate as every other Token purchase.
 */
import React from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import { DhbCoin } from "../components/common/DhbCoin";
import { KitButton, PageSection, ScenePane } from "../components/page/PageKit";
import { useTokenTopUp } from "../components/Wallet/useTokenTopUp";
import { TOKEN_SPENDING_ENABLED } from "../config/storefront";
import { useAuthActions } from "../context/AuthContext";
import { ScreenNames } from "../navigation/ScreenNames";
import { tokenExamples } from "../libs/aiPlanOffers";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

/** 1,000 Tokens is $1. */
const AMOUNTS_USD = [5, 20, 50, 100];
const FEATURED_USD = 20;

export default function PricingScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { requireAuth } = useAuthActions();
  const topUp = useTokenTopUp(() => {});

  return (
    <View style={styles.root}>
      <ScreenHeader title={t("nav.pricing")} icon="buy" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET, paddingTop: 4 }} showsVerticalScrollIndicator={false}>
        <ScenePane style={styles.hero}>
          <Text style={styles.title}>{t("pricing.payAsYouGo")}</Text>
          <Text style={styles.subtitle}>{t("pricing.payAsYouGoText")}</Text>
        </ScenePane>

        {AMOUNTS_USD.map((usd) => (
          <PageSection key={usd}>
            {TOKEN_SPENDING_ENABLED ? <Text style={styles.price}>{`$${usd}`}</Text> : null}
            <View style={styles.tokens}>
              <DhbCoin size={18} />
              <Text style={styles.tokensText}>{(usd * 1000).toLocaleString()}</Text>
            </View>
            <Text style={styles.examples}>{t("pricing.equivalence", tokenExamples(usd * 1000))}</Text>
            {TOKEN_SPENDING_ENABLED ? (
              <KitButton style={styles.cta} variant={usd === FEATURED_USD ? "primary" : "quiet"} onPress={() => requireAuth(topUp.open)} label={t("badgeShowcase.buyTokens")} />
            ) : null}
          </PageSection>
        ))}

        <ScenePane openStyle={{ paddingTop: 12 }}>
          <Text style={styles.footerText}>
            {t("pricing.lookingForPremium")}{" "}
            <Text style={styles.link} onPress={() => navigation.navigate(ScreenNames.Premium)}>
              {t("pricing.seePremiumPlans")}
            </Text>
          </Text>
        </ScenePane>
      </ScrollView>
      {topUp.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  hero: { alignItems: "center", paddingTop: 12, paddingBottom: 18, paddingHorizontal: 16 },
  title: { color: "#FFFFFF", fontSize: 28, fontWeight: "900", textAlign: "center", lineHeight: 32 },
  subtitle: { color: "#A1A1AA", fontSize: 14, lineHeight: 20, textAlign: "center", marginTop: 8 },
  price: { color: "#FFFFFF", fontSize: 32, fontWeight: "900" },
  tokens: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  tokensText: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  examples: { color: "#A1A1AA", fontSize: 13, lineHeight: 19, marginTop: 8 },
  cta: { marginTop: 16 },
  footerText: { color: "#A1A1AA", fontSize: 13, textAlign: "center", lineHeight: 19, paddingHorizontal: 16 },
  link: { color: "#FFFFFF", textDecorationLine: "underline" },
});
