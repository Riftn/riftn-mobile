import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";
import { TokenAmount } from "../common/TokenAmount";
import { formatCount } from "../../libs/format-count";
import { toastSuccess } from "../../libs/toast";
import { APP_TOKENS_QUERY_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { useAuthState } from "../../context/AuthContext";
import {
  buyTokenPack, getTokenPackPrices, getTokenPacks, onStoreTokenPurchase, settleUnfinishedTokenPurchases,
  TOKEN_STORE, TOKEN_STORE_AVAILABLE, type TokenPack,
} from "../../libs/token-store";

export const TOKEN_PACKS_QUERY = "token-store-packs";

/**
 * Buy Tokens with the phone's store (App Store / Google Play). Each row is one
 * pack at the store's own local price; the balance updates once the server has
 * checked the store's receipt.
 */
export default function BuyTokensSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const balance = useAppTokens(open);
  const catalogue = useQuery({
    queryKey: [TOKEN_PACKS_QUERY],
    queryFn: getTokenPacks,
    enabled: open && TOKEN_STORE_AVAILABLE,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const ids = catalogue.data?.packs.map(pack => pack.productId) ?? [];
  const prices = useQuery({
    queryKey: ["token-store-prices", TOKEN_STORE, ids.join(",")],
    queryFn: () => getTokenPackPrices(ids),
    enabled: open && ids.length > 0,
    staleTime: 10 * 60_000,
    retry: 1,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);

  useEffect(() => { if (!open) setMessage(""); }, [open]);

  const forSale = (catalogue.data?.packs ?? []).filter(pack => prices.data?.[pack.productId]);
  const loading = catalogue.isLoading || prices.isLoading;

  function buy(pack: TokenPack) {
    if (!catalogue.data || inFlight.current) return;
    inFlight.current = true;
    setBusy(pack.productId);
    setMessage("");
    buyTokenPack(pack, catalogue.data)
      .then(result => {
        if (result.status === "credited") {
          void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
          toastSuccess(t("tokenStore.added", { defaultValue: "{{amount}} Tokens added", amount: formatCount(result.tokens) }));
        } else if (result.status === "pending") {
          setMessage(t("tokenStore.pending", { defaultValue: "Waiting for the payment to go through. Your Tokens arrive as soon as it does." }));
        } else if (result.status === "held") {
          setMessage(t("tokenStore.held", { defaultValue: "Test purchases are limited to 3 a day." }));
        } else if (result.status !== "cancelled") {
          setMessage(t("tokenStore.failed", { defaultValue: "Couldn’t finish this purchase. If you were charged, your Tokens arrive the next time you open Riftn." }));
        }
      })
      .catch(() => {
        setMessage(t("tokenStore.failed", { defaultValue: "Couldn’t finish this purchase. If you were charged, your Tokens arrive the next time you open Riftn." }));
      })
      .finally(() => {
        inFlight.current = false;
        setBusy(null);
      });
  }

  return (
    <GlassModal visible={open} onClose={onClose} presentation="bottom" scrollable>
      <View className="gap-3 p-5">
        <Text style={{ color: "#fff", fontSize: 20, fontWeight: "700" }}>{t("tokenStore.title", { defaultValue: "Buy Tokens" })}</Text>
        {balance.data && (
          <TokenAmount
            style={{ color: "rgba(255,255,255,0.76)", fontSize: 14 }}
            size={14}
            amount={t("tokenStore.balance", { defaultValue: "Balance: {{amount}}", amount: formatCount(balance.data.balance) })}
          />
        )}
        {loading && <ActivityIndicator color="#fff" style={{ paddingVertical: 24 }} />}
        {!loading && forSale.map(pack => (
          <View key={pack.productId} className="flex-row items-center justify-between gap-3 py-1">
            <TokenAmount
              style={{ color: "#fff", fontSize: 15, fontWeight: "600", flexShrink: 1 }}
              size={15}
              amount={formatCount(pack.tokens)}
            />
            <View style={{ minWidth: 104 }}>
              <KitButton
                label={busy === pack.productId ? "…" : prices.data![pack.productId]}
                disabled={busy !== null}
                onPress={() => buy(pack)}
              />
            </View>
          </View>
        ))}
        {!loading && forSale.length === 0 && (
          <>
            <Text style={{ color: "rgba(255,255,255,0.76)", fontSize: 14 }}>{t("tokenStore.unavailable", { defaultValue: "Tokens can’t be bought right now. Try again later." })}</Text>
            <KitButton variant="quiet" label={t("common.retry", { defaultValue: "Retry" })} onPress={() => { void catalogue.refetch(); void prices.refetch(); }} />
          </>
        )}
        <Text style={{ color: "rgba(255,255,255,0.76)", fontSize: 13, lineHeight: 18 }}>
          {t("tokenStore.terms", { defaultValue: "Tokens are for use inside Riftn: tips, unlocks, the shop and more. They are not cryptocurrency, do not expire and can’t be cashed out." })}
        </Text>
        {!!message && <Text accessibilityLiveRegion="polite" style={{ color: "rgba(255,255,255,0.86)", fontSize: 14 }}>{message}</Text>}
      </View>
    </GlassModal>
  );
}

/**
 * Credits Token packs that were paid for but never reported (app closed mid
 * purchase, no network, Ask to Buy or a pending payment that cleared later).
 * Runs at launch, when the app comes back to the front and when the store
 * says a purchase finished.
 */
export function TokenPurchaseRecovery() {
  const queryClient = useQueryClient();
  const { isSignedIn: signedIn } = useAuthState();
  useEffect(() => {
    if (!TOKEN_STORE_AVAILABLE || !signedIn) return;
    let running = false;
    const settle = () => {
      if (running) return;
      running = true;
      queryClient.fetchQuery({ queryKey: [TOKEN_PACKS_QUERY], queryFn: getTokenPacks, staleTime: 5 * 60_000 })
        .then(settleUnfinishedTokenPurchases)
        .then(count => { if (count) void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] }); })
        .catch(() => {})
        .finally(() => { running = false; });
    };
    const offStore = onStoreTokenPurchase(settle);
    const foreground = AppState.addEventListener("change", state => { if (state === "active") settle(); });
    settle();
    return () => { offStore(); foreground.remove(); };
  }, [queryClient, signedIn]);
  return null;
}
