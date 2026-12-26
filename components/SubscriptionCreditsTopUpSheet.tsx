import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import React, { useState } from "react";
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import GlassModal from "./ui/GlassModal";
import AnyCoinPay from "./Assistant/AnyCoinPay";
import { DhbCoin } from "./common/DhbCoin";
import { TokenPayRows } from "./Subscription/TokenPayRows";
import { useTokenTopUp } from "./Wallet/useTokenTopUp";
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import { useUser } from "../context/AuthContext";
import { APP_TOKENS_QUERY_KEY } from "../hooks/useAppTokens";
import { useTokenCheckout } from "../hooks/useTokenCheckout";
import { toastTokensShort, topUpStudio } from "../libs/riftn-pay";
import { toastError, toastSuccess } from "../libs/toast";

const PRESETS = [5, 10, 25, 50];
const MIN_USD = 1;
/** The server moves at most 100,000 Tokens at a time. */
const MAX_USD = 100;
const TOKENS_PER_USD = 1000;

const usdFormat = (value: number) => value.toLocaleString(undefined, { style: "currency", currency: "USD" });

interface Props {
  visible: boolean;
  onClose: () => void;
}

/** Add to the Studio balance: from Tokens, or with any other coin. */
const SubscriptionCreditsTopUpSheet: React.FC<Props> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const user = useUser();
  const wallet = user?.walletAddress || user?.address;
  const [preset, setPreset] = useState<number | null>(10);
  const [custom, setCustom] = useSurfaceDraft("components/SubscriptionCreditsTopUpSheet.tsx:custom", "");
  const [anyCoin, setAnyCoin] = useState(false);

  const usd = preset ?? Number(custom);
  const validUsd = Number.isFinite(usd) && usd >= MIN_USD && usd <= MAX_USD;
  // Whole tokens, rounded up, so the balance always gets the dollars chosen.
  const tokens = validUsd ? Math.ceil(Math.round(usd * TOKENS_PER_USD * 1e6) / 1e6) : 0;
  const checkout = useTokenCheckout(tokens, visible);
  const buy = useTokenTopUp(onClose);

  const added = () => {
    void queryClient.invalidateQueries({ queryKey: ["subscription-credits"] });
    void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
    toastSuccess(t("credits.topUpDone", { amount: usdFormat(usd) }));
    onClose();
  };
  const topUp = useMutation({
    mutationFn: () => topUpStudio(wallet!, tokens),
    onSuccess: added,
    onError: (error: unknown) => {
      if (!toastTokensShort(error)) toastError(error, t("credits.topUpFailed"));
    },
  });
  const busy = topUp.isPending;
  const ready = validUsd && !busy && !!wallet;

  return (
    <>
      <GlassModal visible={visible && !buy.showing} onClose={() => !busy && onClose()} onBack={anyCoin && !busy ? () => setAnyCoin(false) : undefined} presentation="center" blurIntensity={40}>
        <View className="p-5">
          <View className="flex-row items-center mb-4">
            <DhbCoin size={20} />
            <Text className="text-white text-lg font-semibold ml-2">{t("credits.topUpTitle")}</Text>
          </View>

          {anyCoin && wallet ? (
            <AnyCoinPay usdNeeded={usd} account={wallet} onBack={() => setAnyCoin(false)} onFunded={added} />
          ) : (
            <>
              <View className="flex-row mb-3" style={{ gap: 8 }}>
                {PRESETS.map((value) => (
                  <TouchableOpacity
                    key={value}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ selected: preset === value }}
                    onPress={() => {
                      setPreset(value);
                      setCustom.complete(custom, "");
                    }}
                    activeOpacity={0.7}
                    className="flex-1"
                  >
                    {/* The fill sits on an inner view: themes repaint a pressable's own background. */}
                    <View
                      className={`h-10 rounded-xl border items-center justify-center ${
                        preset === value ? "bg-white border-white" : "bg-white/5 border-white/10"
                      }`}
                    >
                      <Text className={`text-sm font-semibold ${preset === value ? "text-black" : "text-white"}`}>${value}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput
                editable={!busy}
                keyboardType="decimal-pad"
                placeholder={t("credits.topUpCustom")}
                placeholderTextColor="#71717a"
                value={custom}
                onChangeText={(text) => {
                  setCustom(text.replace(/[^0-9.]/g, ""));
                  setPreset(null);
                }}
                className="mb-3 px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white"
              />

              <TokenPayRows
                cost={tokens}
                balance={checkout.balance}
                note={t(checkout.short ? "appTokens.errorInsufficient" : "credits.subscriptionTokensOnly")}
              />

              <TouchableOpacity
                onPress={() => (checkout.short ? buy.open() : topUp.mutate())}
                disabled={!ready}
                activeOpacity={0.8}
                accessibilityRole="button"
                className={`mt-4 py-3 rounded-xl items-center ${ready ? "bg-white" : "bg-white/30"}`}
              >
                {busy ? (
                  <ActivityIndicator color="#000" />
                ) : (
                  <Text className="text-black font-semibold">
                    {!validUsd
                      ? t("credits.topUpRange", { min: usdFormat(MIN_USD), max: usdFormat(MAX_USD) })
                      : checkout.short
                        ? t("badgeShowcase.buyTokens")
                        : t("credits.topUpConfirm", { amount: usdFormat(usd) })}
                  </Text>
                )}
              </TouchableOpacity>
              {DIGITAL_PURCHASES_ENABLED ? (
                <TouchableOpacity
                  onPress={() => setAnyCoin(true)}
                  disabled={!ready}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  className="mt-1 items-center justify-center"
                  style={{ minHeight: 44 }}
                >
                  <Text className="text-zinc-300 text-sm font-semibold">{t("agents.fee.otherCurrencies")}</Text>
                </TouchableOpacity>
              ) : null}
            </>
          )}
        </View>
      </GlassModal>
      {buy.sheet}
    </>
  );
};

export default SubscriptionCreditsTopUpSheet;
