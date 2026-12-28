import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, I18nManager, Image, Pressable, Text, View } from "react-native";
import { ChevronRight, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { useAppTokens } from "../../hooks/useAppTokens";
import { indicativeDhb } from "../../config/ai-models.constants";
import { TOKEN_STORE_AVAILABLE } from "../../libs/token-store";
import { useKitColors } from "../page/PageKit";
import Icon, { type IconName } from "../ui/Icon";
import PeerEstimate from "../Dpay/PeerEstimate";
import { useTokenStorePurchase } from "../Wallet/BuyTokensSheet";
import type { PaywallModelOption } from "./CreditPaywallSheet";

const muted = "rgba(255,255,255,0.74)";
const line = "rgba(255,255,255,0.13)";
const tokenCoin = require("../../assets/web-icons/dehub-coin.png");
const PACKS = [1_000, 5_000, 10_000, 25_000, 50_000, 100_000];

/** The three smallest packs that cover what is missing. */
export const packsFor = (missing: number) => PACKS.filter(pack => pack >= missing).slice(0, 3);

type Props = {
  /** The price, and what the in-app balance already puts towards it. */
  cost: number;
  held: number;
  icon: IconName;
  /** What was asked for, and the picture it starts from. */
  prompt?: string;
  picture?: string;
  model: PaywallModelOption;
  detail?: string;
  /** Every model for this job, and how many pictures it makes. */
  models: PaywallModelOption[];
  quantity: number;
  onSelectModel: (id: string) => void;
  /** Opens the coins that can pay just what is missing. */
  onPayGap: () => void;
  /** The Tokens are in: pay for the job and start it. */
  onFunded: () => void;
  onClose: () => void;
  /** The job is being paid for or started. */
  busy: boolean;
};

/**
 * Running out of Tokens while creating. One button adds a pack and starts the
 * job that was waiting; nobody has to come back and set it up again.
 */
export function TopUpAndCreate({ cost, held, icon, prompt, picture, model, detail, models, quantity, onSelectModel, onPayGap, onFunded, onClose, busy }: Props) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const colors = useKitColors();
  const [picked, setPicked] = useState<number | null>(null);
  const [view, setView] = useState<"packs" | "models" | "pay">("packs");
  const missing = Math.max(1, Math.ceil(cost - held));
  const packs = packsFor(missing);
  const pack = packs.find(size => size === picked) ?? packs[0];
  const amount = (tokens: number) => Math.floor(tokens).toLocaleString();
  const radius = colors.isMinimal ? 0 : 10;

  // The job starts once per payment, however the payment is noticed.
  const started = useRef(false);
  const start = () => {
    if (started.current) return;
    started.current = true;
    setView("packs");
    onFunded();
  };

  // A payment made outside the store lands on the server first, so look for it
  // while the ways to pay are open.
  const { data: account, refetch } = useAppTokens(true);
  const now = account ? Number(account.balance) : null;
  const before = useRef<number | null>(null);
  if (before.current === null) before.current = now;
  const arrived = now !== null && before.current !== null ? now - before.current : 0;
  useEffect(() => {
    if (view !== "pay") return;
    const timer = setInterval(() => { void refetch(); }, 5_000);
    return () => clearInterval(timer);
  }, [view, refetch]);
  useEffect(() => {
    if (view === "pay" && arrived >= missing) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, arrived, missing]);

  const store = useTokenStorePurchase(TOKEN_STORE_AVAILABLE, start);
  const forSale = (size: number) => store.forSale.find(item => Number(item.tokens) === size);
  const priceOf = (size: number) => {
    const item = forSale(size);
    return (item && store.prices.data?.[item.productId]) || `$${(size / 1_000).toLocaleString()}`;
  };
  const paying = busy || !!store.busy;
  const add = () => {
    started.current = false;
    const product = forSale(pack);
    if (product) store.buy(product);
    else setView("pay");
  };
  const affordable = models
    .filter(option => option.id !== model.id && !option.unavailableReason)
    .map(option => ({ ...option, tokens: indicativeDhb(option.baseCostUsd, quantity) }))
    .filter(option => option.tokens > 0 && option.tokens <= held)
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 6);

  const link = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" disabled={paying} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 44, alignItems: "center", justifyContent: "center", opacity: paying ? 0.45 : pressed ? 0.7 : 1 })}>
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600", textAlign: "center", textDecorationLine: "underline" }}>{label}</Text>
    </Pressable>
  );
  const row = (first: ReactNode, last: ReactNode) => (
    <View className="flex-row items-center justify-between" style={{ gap: 12 }}>{first}{last}</View>
  );
  const coins = (label: string) => (
    <View className="flex-row items-center" style={{ gap: 5 }}>
      <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{label}</Text>
      <Image source={tokenCoin} accessibilityIgnoresInvertColors style={{ width: 16, height: 16 }} />
    </View>
  );

  return (
    <View style={{ paddingHorizontal: 20 }} testID="top-up-and-create">
      <View className="flex-row items-center justify-between" style={{ minHeight: 32, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: "#fff", fontSize: 20, fontWeight: "700", flexShrink: 1 }}>
          {view === "models"
            ? t("topUp.smallerTitle", { defaultValue: "Make it with {{amount}} Tokens", amount: amount(held) })
            : t("topUp.short", { defaultValue: "{{amount}} Tokens short", amount: missing.toLocaleString() })}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })} disabled={paying} onPress={onClose}
          style={{ width: 44, height: 44, marginEnd: -12, alignItems: "center", justifyContent: "center" }}>
          <X size={20} color="#fff" />
        </Pressable>
      </View>

      {view === "pay" ? (
        <View style={{ marginHorizontal: -16, marginTop: 8 }}>
          <PeerEstimate appTokens atLeast={pack} onBack={() => setView("packs")} onCredited={start} />
        </View>
      ) : <>
        <View className="flex-row items-center" style={{ gap: 12, marginTop: 12 }}>
          <View style={{ width: 56, height: 64, borderRadius: radius, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: line }}>
            {picture ? <Image source={{ uri: picture }} style={{ width: 56, height: 64 }} resizeMode="cover" /> : <Icon name={icon} size={24} color="#FFFFFF" />}
          </View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={{ color: "#fff", fontSize: 15, fontWeight: "700" }}>{prompt?.trim() || model.name}</Text>
            <Text numberOfLines={1} style={{ color: muted, fontSize: 13, marginTop: 2 }}>{[prompt?.trim() ? model.name : "", detail].filter(Boolean).join(", ")}</Text>
          </View>
        </View>

        {view === "models" ? <>
          <View style={{ marginTop: 12, borderTopWidth: 1, borderColor: line }}>
            {affordable.map(option => (
              <Pressable key={option.id} accessibilityRole="button" onPress={() => { setView("packs"); onSelectModel(option.id); }}
                style={({ pressed }) => ({ minHeight: 56, paddingVertical: 8, borderBottomWidth: 1, borderColor: line, justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
                {row(
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700" }}>{option.name}</Text>
                    <Text numberOfLines={1} style={{ color: muted, fontSize: 13 }}>{option.description}</Text>
                  </View>,
                  <View className="flex-row items-center" style={{ gap: 4 }}>
                    {coins(option.tokens.toLocaleString())}
                    <ChevronRight size={16} color="#fff" style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined} />
                  </View>,
                )}
              </Pressable>
            ))}
          </View>
          {link(t("topUp.keep", { defaultValue: "Add Tokens and keep {{model}}", model: model.name }), () => setView("packs"))}
        </> : <>
          <View style={{ marginTop: 16 }}>
            {row(coins(t("tokenPacks.have", { defaultValue: "You have {{amount}}", amount: amount(held) })),
              <Text style={{ color: muted, fontSize: 14, fontVariant: ["tabular-nums"] }}>{t("topUp.needs", { defaultValue: "Needs {{amount}}", amount: Math.ceil(cost).toLocaleString() })}</Text>)}
          </View>
          <View style={{ height: 6, marginTop: 8, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.16)" }}>
            <View style={{ height: 6, width: `${Math.min(100, (held / cost) * 100)}%`, borderRadius: 3, backgroundColor: isLight ? "#8a6200" : "#f4d49c" }} />
          </View>
          <View className="flex-row" style={{ gap: 8, marginTop: 16 }}>
            {packs.map(size => (
              <Pressable key={size} accessibilityRole="button" accessibilityState={{ selected: size === pack, disabled: paying }} disabled={paying} onPress={() => setPicked(size)} style={{ flex: 1 }}>
                <View style={{ minHeight: 60, borderRadius: radius, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: size === pack ? "#fff" : line, backgroundColor: size === pack ? line : "transparent" }}>
                  <Text maxFontSizeMultiplier={1.2} style={{ color: "#fff", fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{size.toLocaleString()}</Text>
                  <Text maxFontSizeMultiplier={1.2} style={{ color: muted, fontSize: 13 }}>{priceOf(size)}</Text>
                </View>
              </Pressable>
            ))}
          </View>
          <View accessibilityLiveRegion="polite" style={{ minHeight: 44, marginTop: 4, justifyContent: "center" }}>
            {row(<Text style={{ color: muted, fontSize: 14 }}>{t("topUp.left", { defaultValue: "Left after this" })}</Text>, coins(amount(held + pack - cost)))}
          </View>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: paying || store.loading, busy: paying }} disabled={paying || store.loading} onPress={add}
            style={({ pressed }) => ({ opacity: paying || store.loading ? 0.45 : pressed ? 0.85 : 1 })}>
            <View style={{ minHeight: 46, borderRadius: radius, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.activeBg }}>
              {paying ? <ActivityIndicator color={colors.activeInk} /> : (
                <Text style={{ color: colors.activeInk, fontSize: 15, fontWeight: "700", textAlign: "center" }}>
                  {t("topUp.add", { defaultValue: "Add {{amount}} for {{price}} and create", amount: pack.toLocaleString(), price: priceOf(pack) })}
                </Text>
              )}
            </View>
          </Pressable>
          {!!store.message && <Text accessibilityLiveRegion="polite" style={{ color: "#fff", fontSize: 13, marginTop: 10, textAlign: "center" }}>{store.message}</Text>}
          <Text style={{ color: muted, fontSize: 13, marginTop: 10, textAlign: "center" }}>{t("tokenPacks.once", { defaultValue: "One payment. It never renews." })}</Text>
          {link(t("topUp.gap", { defaultValue: "Pay just the {{amount}} another way, about {{price}}", amount: missing.toLocaleString(), price: `$${Math.max(0.01, missing / 1_000).toFixed(2)}` }), onPayGap)}
          {affordable.length > 0 && link(t("topUp.smaller", { defaultValue: "Make it with the {{amount}} you have", amount: amount(held) }), () => setView("models"))}
        </>}
      </>}
    </View>
  );
}
