import React, { memo } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { buyAlertExplorer, fmtPrice } from "../../libs/group-bots";

/**
 * A buy bot post in a community chat. Its body is the trade as JSON; web has
 * always drawn it as a card, and the app printed the raw JSON. Same fields and
 * order as web's BuyAlertCard.
 */
interface BuyAlertData {
  ethSpent: number;
  ethUsd: number;
  dhbAmount: number;
  dhbUsd: number;
  buyerAddress: string;
  shortBuyer: string;
  txHash: string;
  newBalance: number;
  balanceChangePct: number;
  priceUsd: number;
  marketCapUsd: number | null;
  /** Set by the per-group bot; older DHB-only alerts leave these out. */
  symbol?: string;
  chainId?: string;
  amount?: number;
  usd?: number;
}

const COIN = require("../../assets/web-icons/dehub-coin.png");

// toLocaleString builds a number formatter on every call, which is slow on
// Hermes, and a busy token chat draws up to four of these per card. One
// formatter, made on first use; the digits come out the same either way.
let grouper: Intl.NumberFormat | null | undefined;
function grouped(n: number): string {
  if (grouper === undefined) {
    try {
      grouper = new Intl.NumberFormat("en-US");
    } catch {
      grouper = null;
    }
  }
  return grouper ? grouper.format(n) : n.toLocaleString("en-US");
}

function usd(n: number, decimals = 2): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${grouped(Math.round(n))}`;
  return `$${n.toFixed(decimals)}`;
}
function tokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return grouped(Math.round(n));
  return n.toFixed(2);
}

// The chat list parses a card's body each time it draws the row. Keeping the
// last results means the same body hands back the same object, so the
// memoised card below can skip a row whose trade has not changed.
const PARSED_MAX = 300;
const parsed = new Map<string, BuyAlertData | null>();

export function parseBuyAlert(content: string | null | undefined): BuyAlertData | null {
  if (!content) return null;
  const known = parsed.get(content);
  if (known !== undefined) return known;
  let result: BuyAlertData | null;
  try {
    const d = JSON.parse(content);
    result = d && typeof d === "object" && typeof d.dhbAmount === "number" ? (d as BuyAlertData) : null;
  } catch {
    result = null;
  }
  if (parsed.size >= PARSED_MAX) parsed.clear();
  parsed.set(content, result);
  return result;
}

function Row({ icon, label, children }: { icon: string; label: string; children: React.ReactNode }) {
  return (
    <View className="flex-row items-center gap-1.5 flex-wrap">
      <Text className="text-sm">{icon}</Text>
      <Text className="text-zinc-400 text-xs">{label}</Text>
      {children}
    </View>
  );
}

export const BuyAlertCard = memo(function BuyAlertCard({ data, time }: { data: BuyAlertData; time: string }) {
  const { t } = useTranslation();
  const open = (url: string) => { void Linking.openURL(url); };
  const explorer = buyAlertExplorer(data.chainId);
  const isDhb = !data.symbol || data.symbol.toUpperCase() === "DHB";
  const amount = data.amount ?? data.dhbAmount ?? 0;
  const spentUsd = data.usd ?? data.dhbUsd ?? 0;
  return (
    <View className="mx-3 my-1.5 rounded-xl bg-white/5 border border-white/10 px-3 py-2.5">
      <View className="flex-row items-center gap-1.5 mb-2">
        {isDhb ? (
          <Image source={COIN} style={{ width: 20, height: 20 }} />
        ) : (
          <View className="w-5 h-5 rounded-full bg-white/15 items-center justify-center">
            <Text className="text-white text-[10px] font-bold">{(data.symbol ?? "?").slice(0, 1)}</Text>
          </View>
        )}
        <Text className="text-white font-bold text-sm">
          {isDhb
            ? t("communities.buyAlert.title", { defaultValue: "{{amount}} BUY", amount: tokens(amount) })
            : t("communities.buyAlert.titleToken", { defaultValue: "{{amount}} ${{symbol}} BUY", amount: tokens(amount), symbol: data.symbol })}
        </Text>
        <Text className="text-zinc-500 text-[10px] ml-auto">{time}</Text>
      </View>
      <View className="gap-1.5">
        <Row icon="💸" label={t("communities.buyAlert.spent", { defaultValue: "Spent:" })}>
          <Text className="text-white font-semibold text-xs">
            {data.ethSpent > 0 ? `${data.ethSpent.toFixed(4)} ETH` : usd(spentUsd)}
            {data.ethSpent > 0 && data.ethUsd > 0 ? <Text className="text-zinc-400 font-normal">{` (${usd(data.ethUsd)})`}</Text> : null}
          </Text>
        </Row>
        <Row icon="🟢" label={t("communities.buyAlert.buyer", { defaultValue: "Buyer:" })}>
          <Text className="text-blue-400 text-xs" onPress={() => { if (data.buyerAddress) open(`${explorer}/address/${data.buyerAddress}`); }}>
            {data.shortBuyer}
          </Text>
          {!!data.txHash && (
            <Pressable accessibilityRole="link" hitSlop={8} onPress={() => open(`${explorer}/tx/${data.txHash}`)}>
              <Text className="text-zinc-400 text-xs underline">{t("communities.buyAlert.txn", { defaultValue: "Txn" })}</Text>
            </Pressable>
          )}
        </Row>
        {data.newBalance > 0 && (
          <Row icon="🔼" label={t("communities.buyAlert.balance", { defaultValue: "Balance:" })}>
            <Text className="text-white font-semibold text-xs">
              {tokens(data.newBalance)}
              {data.balanceChangePct > 0 ? <Text className="text-zinc-400 font-normal">{` (+${data.balanceChangePct.toFixed(2)}%)`}</Text> : null}
            </Text>
          </Row>
        )}
        <Row icon="💲" label={t("communities.buyAlert.price", { defaultValue: "Price:" })}>
          <Text className="text-white font-semibold text-xs">{fmtPrice(data.priceUsd)}</Text>
        </Row>
        {data.marketCapUsd != null && (
          <Row icon="📊" label={t("communities.buyAlert.marketCap", { defaultValue: "Market cap:" })}>
            <Text className="text-white font-semibold text-xs">{usd(data.marketCapUsd, 0)}</Text>
          </Row>
        )}
      </View>
    </View>
  );
});
