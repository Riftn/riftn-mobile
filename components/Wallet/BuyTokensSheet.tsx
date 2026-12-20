import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";
import { useBadgeTierLabel } from "../../i18n/badge-tier-label";
import { useBadgeScale } from "../../hooks/useBadgeScale";
import { badgeImage, badgeThresholds, getBadgeStanding } from "../../libs/misc";
import { formatCount } from "../../libs/format-count";
import { toastSuccess } from "../../libs/toast";
import { APP_TOKENS_QUERY_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { useAuthState, useUser } from "../../context/AuthContext";
import {
  buyTokenPack, getTokenPackPrices, getTokenPacks, onStoreTokenPurchase, settleUnfinishedTokenPurchases,
  TOKEN_STORE, TOKEN_STORE_AVAILABLE, type TokenPack,
} from "../../libs/token-store";

export const TOKEN_PACKS_QUERY = "token-store-packs";

const gold = "#f4d49c";
const muted = "rgba(255,255,255,0.72)";

export function BadgePreview({ owned, pack }: { owned: number; pack: number }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const user = useUser();
  const label = useBadgeTierLabel();
  const scale = useBadgeScale();
  const ladder = badgeThresholds(scale);
  const preview = getBadgeStanding(owned + pack, { scale, lock: user?.badgeLock, username: user?.username });
  const start = Math.max(0, Math.min(preview.index - 1, ladder.length - 4));
  const visible = expanded ? ladder : ladder.slice(start, start + 4);
  const fill = Math.max(0, Math.min(1, (preview.index - start + preview.progress) / 3));
  return (
    <View style={{ gap: 12 }}>
      <View className="flex-row items-center justify-between">
        <Text style={{ color: "#fff", fontWeight: "600", fontSize: 16 }}>{t("tokenPacks.progress", { defaultValue: "Badge progress" })}</Text>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} hitSlop={8} onPress={() => setExpanded(!expanded)}>
          <Text style={{ color: muted, paddingVertical: 8 }}>{expanded ? t("tokenPacks.less", { defaultValue: "Show less" }) : t("tokenPacks.all", { defaultValue: "All {{count}} tiers ›", count: ladder.length })}</Text>
        </Pressable>
      </View>
      <View className="flex-row items-center gap-3">
        <Image source={preview.image ?? badgeImage(ladder[0].name)} resizeMode="contain" style={{ width: 56, height: 56, opacity: preview.tier ? 1 : 0.4 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: muted }}>{t("tokenPacks.with", { defaultValue: "With this pack" })}</Text>
          <Text style={{ color: "#fff", fontSize: 21, fontWeight: "700" }}>{preview.tier ? label(preview.tier) : t("badgeAscension.noBadgeYet")}</Text>
        </View>
      </View>
      {!preview.tier && <View style={{ height: 4, backgroundColor: "#393939" }}>
        <View style={{ height: 4, backgroundColor: gold, width: `${preview.progress * 100}%` }} />
      </View>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12 }}>
        {!expanded && !!preview.tier && <View style={{ position: "absolute", top: 45, left: "12.5%", right: "12.5%", height: 2, backgroundColor: "#393939" }}>
          <View style={{ height: 2, backgroundColor: gold, width: `${fill * 100}%` }} />
        </View>}
        {visible.map((tier, i) => {
          const reached = (expanded ? i : start + i) <= preview.index;
          return (
            <View key={tier.name} style={{ width: "25%", alignItems: "center", gap: 4 }}>
              <Image source={badgeImage(tier.name)} resizeMode="contain" style={{ width: 36, height: 36 }} />
              <View style={{ width: 12, height: 12, borderRadius: 6, borderColor: "#000", borderWidth: 2, backgroundColor: reached ? gold : "#606064" }} />
              <Text style={{ color: "#fff", fontSize: 11, textAlign: "center", fontWeight: "600" }}>{label(tier.name)}</Text>
              <Text style={{ color: reached ? gold : muted, fontSize: 12, marginTop: "auto" }}>{formatCount(tier.min)}</Text>
            </View>
          );
        })}
      </View>
      <Text accessibilityLiveRegion="polite" style={{ color: "#fff", textAlign: "center", fontSize: 13 }}>
        {preview.nextTier ? t("tokenPacks.remaining", { defaultValue: "{{amount}} more Tokens for {{tier}}", amount: Math.ceil(preview.remaining).toLocaleString(), tier: label(preview.nextTier) }) : t("tokenPacks.top", { defaultValue: "Top tier reached" })}
      </Text>
    </View>
  );
}

export function useTokenStorePurchase(open: boolean) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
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

  return { catalogue, forSale, prices, loading, busy, message, buy };
}

/**
 * Buy Tokens with the phone's store (App Store / Google Play). Each option is one
 * pack at the store's own local price; the balance updates once the server has
 * checked the store's receipt.
 */
export default function BuyTokensSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const balance = useAppTokens(open);
  const { catalogue, forSale, prices, loading, busy, message, buy } = useTokenStorePurchase(open);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = forSale.find(pack => pack.productId === picked) ?? forSale.find(pack => Number(pack.tokens) === 5000) ?? forSale[0];
  return (
    <GlassModal visible={open} onClose={onClose} presentation="bottom" scrollable>
      <View className="gap-3 p-5">
        <Text style={{ color: "#fff", fontSize: 20, fontWeight: "700" }}>{t("tokenStore.title", { defaultValue: "Buy Tokens" })}</Text>
        {loading && <ActivityIndicator color="#fff" style={{ paddingVertical: 24 }} />}
        {!loading && selected && (
          <>
            {balance.data && <BadgePreview owned={Number(balance.data.balance) + Number(balance.data.staked || 0)} pack={Number(selected.tokens)} />}
            <View className="flex-row items-center justify-between" style={{ marginTop: 12 }}>
              <Text style={{ color: "#fff", fontWeight: "600", fontSize: 16 }}>{t("tokenPacks.choose", { defaultValue: "Choose a pack" })}</Text>
              {balance.data && <Text style={{ color: muted, fontSize: 13 }}>{t("tokenPacks.owned", { defaultValue: "{{amount}} owned", amount: Number(balance.data.balance).toLocaleString() })}</Text>}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8, marginHorizontal: -4 }}>
              {forSale.map(pack => {
                const active = selected.productId === pack.productId;
                return (
                  <View key={pack.productId} style={{ width: "33.33%", paddingHorizontal: 4 }}>
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: active, disabled: !!busy }}
                      disabled={!!busy} onPress={() => setPicked(pack.productId)}
                      style={{ alignItems: "center", justifyContent: "center", minHeight: 66, borderRadius: 10, borderWidth: 1, borderColor: active ? "#f4d49c99" : "#ffffff26" }}>
                      <Text style={{ color: active ? "#fff" : muted, fontSize: 17, fontWeight: "600" }}>{Number(pack.tokens).toLocaleString()}</Text>
                      <Text style={{ color: active ? gold : muted, textAlign: "center", paddingTop: 4 }}>
                        {prices.data?.[pack.productId]}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
            <View className="flex-row items-center justify-between" style={{ paddingVertical: 16 }}>
              <Text style={{ color: muted }}>{t("tokenPacks.payWith", { defaultValue: "Pay with" })}</Text>
              <Text style={{ color: "#fff", fontWeight: "600" }}>{TOKEN_STORE === "apple" ? "App Store" : "Google Play"}</Text>
            </View>
            <Text style={{ color: muted, fontSize: 13 }}>{t("tokenStore.cardEligibility", { defaultValue: "Check your store’s payment settings to see if your debit or credit card is accepted." })}</Text>
            <View className="flex-row items-center justify-between">
              <Text style={{ color: "#fff", fontSize: 18, fontWeight: "600" }}>{t("tokenPacks.total", { defaultValue: "Total" })}</Text>
              <Text accessibilityLiveRegion="polite" style={{ color: "#fff", fontSize: 24, fontWeight: "700" }}>{prices.data?.[selected.productId]}</Text>
            </View>
            <KitButton label={busy ? "…" : t("tokenStore.title", { defaultValue: "Buy Tokens" })} disabled={!!busy} onPress={() => buy(selected)} />
          </>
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
