import React, { useState } from "react";
import LoadErrorState from "../ui/LoadErrorState";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { useAdAccount, useAdPayments } from "../../hooks/useAds";
import { appLocale } from "../../libs/date.util";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { TokenAmount } from "../common/TokenAmount";
import { PagePanel, tileStyles } from "../page/TileCard";
import { KitButton } from "../page/PageKit";
import { AdMoney, adStyles, usd } from "./AdsParts";
import { AdTopUpSheet } from "./AdTopUpSheet";

export function AdsBilling() {
  const { t } = useTranslation();
  const { data: account } = useAdAccount();
  const payments = useAdPayments();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PagePanel>
        <View style={{ gap: 6 }}>
          <Text style={adStyles.muted}>{t("ads.adsBalance")}</Text>
          <AdMoney value={account?.balance_usd} size={26} bold />
          {account ? <Text style={adStyles.muted}>{t("ads.accountTotals", { spent: usd(account.total_spent_usd), deposited: usd(account.total_deposited_usd) })}</Text> : null}
          {TOKEN_SPENDING_ENABLED ? <KitButton style={{ marginTop: 8 }} label={t("ads.addToBalance")} onPress={() => setAdding(true)} /> : null}
        </View>
      </PagePanel>
      <Text accessibilityRole="header" style={[tileStyles.heading, { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 }]}>{t("ads.paymentHistory")}</Text>
      <PagePanel>
        {payments.isLoading ? <PageContentSkeleton section style={{ paddingHorizontal: 0 }} /> : payments.isLoadingError ? (
          <LoadErrorState compact onRetry={payments.refetch} />
        ) : !payments.data?.length ? (
          <Text style={[adStyles.muted, { paddingVertical: 12 }]}>{t("ads.noPayments")}</Text>
        ) : payments.data.map((payment, index) => (
          <View key={payment.id} style={[adStyles.between, styles.payment, index > 0 && styles.next]}>
            <View>
              <Text style={adStyles.strong}>{usd(payment.usd_value)}</Text>
              <View style={adStyles.inline}>
                <TokenAmount amount={Number(payment.dhb_amount).toLocaleString()} size={12} style={adStyles.muted} />
                <Text style={adStyles.muted}>· {payment.chain === "App" ? t("ads.fromApp") : payment.chain}</Text>
              </View>
            </View>
            <Text style={adStyles.muted}>{new Date(payment.created_at).toLocaleDateString(appLocale())}</Text>
          </View>
        ))}
      </PagePanel>
      <AdTopUpSheet visible={adding} onClose={() => setAdding(false)} />
    </>
  );
}

const styles = StyleSheet.create({ payment: { paddingVertical: 9 }, next: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.10)" } });
