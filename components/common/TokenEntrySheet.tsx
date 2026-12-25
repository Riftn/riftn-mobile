import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { APP_TOKENS_QUERY_KEY } from "../../hooks/useAppTokens";
import { tokenPayErrorKey, useTokenCheckout } from "../../hooks/useTokenCheckout";
import { enterWithTokens } from "../../libs/token-entry";
import { toastError, toastSuccess } from "../../libs/toast";
import type { TokenEntryKind } from "../../services/app-tokens.service";
import { TokenPayRows } from "../Subscription/TokenPayRows";
import GlassModal from "../ui/GlassModal";
import { useTokenTopUp } from "../Wallet/useTokenTopUp";

interface Props {
  visible: boolean;
  onClose: () => void;
  kind: TokenEntryKind;
  id: string;
  name: string;
  price: number;
  wallet: string;
  /** Paid and confirmed: let them in. */
  onPaid: () => void;
}

/** The one yes before Tokens leave the balance for a group, channel or event. */
export default function TokenEntrySheet({ visible, onClose, kind, id, name, price, wallet, onPaid }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const tokenPay = useTokenCheckout(price, visible, "markets");
  const topUp = useTokenTopUp(onClose);
  const pay = useMutation({
    mutationFn: () => enterWithTokens({ kind, id, price, wallet }),
    onSuccess: () => {
      toastSuccess(t("tokenEntry.done"));
      onClose();
      onPaid();
    },
    onError: (error: any) => {
      const key = tokenPayErrorKey(error);
      if (key) toastError(null, t(key));
      else toastError(error, t("common.somethingWentWrong"));
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] }); },
  });
  const busy = pay.isPending;

  return (
    <>
      <GlassModal visible={visible && !topUp.showing} onClose={() => { if (!busy) onClose(); }} presentation="bottom" dragFromContent dismissible={!busy}>
        <View style={s.body}>
          <Text style={s.title}>{t("tokenEntry.title", { name })}</Text>
          <TokenPayRows
            label={t("tokenEntry.fee")}
            cost={price}
            balance={tokenPay.balance}
            note={t(tokenPay.short ? "appTokens.errorInsufficient" : "tokenEntry.note")}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => (tokenPay.short ? topUp.open() : pay.mutate())}
            disabled={busy}
            style={[s.pay, busy && { opacity: 0.6 }]}
          >
            {busy ? <ActivityIndicator size="small" color="#09090B" /> : null}
            <Text style={s.payText}>{t(tokenPay.short ? "badgeShowcase.buyTokens" : "tokenEntry.pay")}</Text>
          </Pressable>
          {!tokenPay.short && DIGITAL_PURCHASES_ENABLED ? (
            <Pressable accessibilityRole="button" onPress={topUp.open} disabled={busy} style={s.other}>
              <Text style={s.otherText}>{t("agents.fee.otherCurrencies")}</Text>
            </Pressable>
          ) : null}
        </View>
      </GlassModal>
      {topUp.sheet}
    </>
  );
}

const s = StyleSheet.create({
  body: { padding: 18, gap: 14 },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", textAlign: "center" },
  pay: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 12, backgroundColor: "#F4F4F5" },
  payText: { color: "#09090B", fontSize: 15, fontWeight: "700" },
  other: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  otherText: { color: "#D4D4D8", fontSize: 14, fontWeight: "600" },
});
