import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";
import { formatCount } from "../../libs/format-count";
import { toastSuccess } from "../../libs/toast";
import { useQuickClose } from "../../hooks/useQuickClose";
import { APP_TOKENS_QUERY_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { BuyTokensDial, BuyTokensHeader } from "./BuyTokensDial";
import { TOKEN_PACKS_QUERY } from "./TokenPurchaseRecovery";
import {
  buyTokenPack, getTokenPackPrices, getTokenPacks,
  TOKEN_STORE, TOKEN_STORE_AVAILABLE, type TokenPack,
} from "../../libs/token-store";

export { TOKEN_PACKS_QUERY };

export function useTokenStorePurchase(open: boolean, onCredited?: () => void) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const catalogue = useQuery({
    queryKey: [TOKEN_PACKS_QUERY],
    queryFn: getTokenPacks,
    enabled: open && TOKEN_STORE_AVAILABLE,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const ids = catalogue.data?.packs?.map(pack => pack.productId) ?? [];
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
          toastSuccess(t("tokenStore.added", { defaultValue: "{{amount}} tokens added", amount: formatCount(result.tokens) }));
          onCredited?.();
        } else if (result.status === "pending") {
          setMessage(t("tokenStore.pending", { defaultValue: "Waiting for the payment to go through. Your tokens arrive as soon as it does." }));
        } else if (result.status === "held") {
          setMessage(t("tokenStore.held", { defaultValue: "Test purchases are limited to 3 a day." }));
        } else if (result.status !== "cancelled") {
          setMessage(t("tokenStore.failed", { defaultValue: "Couldn’t finish this purchase. If you were charged, your tokens arrive the next time you open Riftn." }));
        }
      })
      .catch(() => {
        setMessage(t("tokenStore.failed", { defaultValue: "Couldn’t finish this purchase. If you were charged, your tokens arrive the next time you open Riftn." }));
      })
      .finally(() => {
        inFlight.current = false;
        setBusy(null);
      });
  }

  return { catalogue, forSale, prices, loading, busy, message, buy };
}

/**
 * Buy Tokens with the phone's store (App Store / Google Play). Each stop on the
 * dial is one pack at the store's own local price; the balance updates once the server has
 * checked the store's receipt.
 */
export default function BuyTokensSheet({ open, onClose, onCredited, atLeast }: { open: boolean; onClose: () => void; onCredited?: () => void; atLeast?: number }) {
  const { t } = useTranslation();
  const { shown, close } = useQuickClose(open, onClose);
  const balance = useAppTokens(open);
  const { catalogue, forSale, prices, loading, busy, message, buy } = useTokenStorePurchase(open, onCredited);
  const [picked, setPicked] = useState<number | null>(null);
  const [storeNote, setStoreNote] = useState(false);
  const packs = [...forSale].sort((a, b) => Number(a.tokens) - Number(b.tokens));
  const covers = atLeast ? packs.find(pack => Number(pack.tokens) >= atLeast) ?? packs[packs.length - 1] : undefined;
  const selected = packs.find(pack => Number(pack.tokens) === picked) ?? covers ?? packs.find(pack => Number(pack.tokens) === 10000) ?? packs[0];
  return (
    <GlassModal visible={shown} onClose={close} presentation="bottom" scrollable dragFromContent
      header={<View className="px-5 pb-1 pt-5"><BuyTokensHeader onClose={close} /></View>}>
      <View className="gap-1 px-5 pb-5">
        {loading && <ActivityIndicator color="#fff" style={{ paddingVertical: 24 }} />}
        {!loading && selected && (
          <BuyTokensDial packs={packs.map(pack => Number(pack.tokens))} value={Number(selected.tokens)} onChange={setPicked}
            owned={balance.data && Number(balance.data.balance) + Number(balance.data.staked || 0)} balance={balance.data && Number(balance.data.balance)}
            price={prices.data?.[selected.productId] ?? ""} busy={!!busy} onBuy={() => buy(selected)}
            payLabel={TOKEN_STORE === "apple" ? "App Store" : "Google Play"} onPayWith={() => setStoreNote(!storeNote)}
            payNote={storeNote ? t("tokenStore.cardEligibility", { defaultValue: "Check your store’s payment settings to see if your debit or credit card is accepted." }) : undefined} />
        )}
        {!loading && forSale.length === 0 && (
          <>
            <Text style={{ color: "rgba(255,255,255,0.76)", fontSize: 14 }}>{t("tokenStore.unavailable", { defaultValue: "Tokens can’t be bought right now. Try again later." })}</Text>
            <KitButton variant="quiet" label={t("common.retry", { defaultValue: "Retry" })} onPress={() => { void catalogue.refetch(); void prices.refetch(); }} />
          </>
        )}
        {!!message && <Text accessibilityLiveRegion="polite" style={{ color: "rgba(255,255,255,0.86)", fontSize: 14 }}>{message}</Text>}
      </View>
    </GlassModal>
  );
}
