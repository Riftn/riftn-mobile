import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { APP_TOKENS_QUERY_KEY } from "../../hooks/useAppTokens";
import { tokenPayErrorKey, useTokenCheckout } from "../../hooks/useTokenCheckout";
import { toastError } from "../../libs/toast";
import { newAppTokenKey, payLiveCaptions } from "../../services/app-tokens.service";
import { ButtonLoader } from "../DeHubLoader";
import { TokenPayRows } from "../Subscription/TokenPayRows";
import { useTokenTopUp } from "../Wallet/useTokenTopUp";
import { KitButton } from "../page/PageKit";
import GlassModal from "../ui/GlassModal";

// One payment keeps its key until the server confirms it: pressing again after
// a lost connection, even on a new sheet, is never taken twice.
let openKey: string | null = null;

/** The one yes before Tokens are taken for subtitle time. */
export default function LiveCaptionsPaySheet({ visible, streamId, price, onClose, onPaid, onRefused }: {
  visible: boolean;
  streamId: string;
  price: { tokens: number; minutes: number };
  onClose: () => void;
  onPaid: () => void;
  /** Ask again: a new price or a full house shows on the sheet and the button. */
  onRefused: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const tokenPay = useTokenCheckout(price.tokens, visible, "markets");
  const topUp = useTokenTopUp(onClose);
  const pay = useMutation({
    mutationFn: () => payLiveCaptions({ streamId, tokens: price.tokens, key: (openKey ??= newAppTokenKey()) }),
    onSuccess: () => {
      openKey = null;
      onPaid();
    },
    onError: (error: any) => {
      onRefused();
      toastError(null, t(tokenPayErrorKey(error) ?? (error?.code === "BUSY" ? "liveCaptions.busy" : "liveCaptions.payFailed")));
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] }); },
  });
  const busy = pay.isPending;

  return (
    <>
      <GlassModal visible={visible && !topUp.showing} onClose={() => { if (!busy) onClose(); }} presentation="bottom" dragFromContent dismissible={!busy}>
        <View style={s.body}>
          <Text style={s.title}>{t("liveCaptions.title", { minutes: price.minutes })}</Text>
          <TokenPayRows cost={tokenPay.short ? price.tokens : undefined} balance={tokenPay.balance} note={t(tokenPay.short ? "appTokens.errorInsufficient" : "liveCaptions.note")} />
          <KitButton
            label={tokenPay.short ? t("badgeShowcase.buyTokens") : t("agents.fee.payTokens", { amount: price.tokens.toLocaleString() })}
            icon={busy ? <ButtonLoader /> : undefined}
            onPress={() => (tokenPay.short ? topUp.open() : pay.mutate())}
            disabled={busy}
          />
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
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  other: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  otherText: { color: "#D4D4D8", fontSize: 14, fontWeight: "600" },
});
