import { tokenLabel } from '../../libs/token-label';
import LoadErrorState from "../ui/LoadErrorState";
import React, { useEffect, useCallback } from "react";
import { View, Text, TouchableOpacity, Image } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { PageSection } from "../page/PageKit";
import { openInApp, getTransactionLink } from "../../libs/links.utils";
import { getDpayTnx } from "../../services";
import { formatRelativeFromNow } from "../../libs/date.util";
import baseIcon from "../../assets/chains/base-icon.png";
import bnbIcon from "../../assets/chains/bnb-icon.png";
import { toastError } from "../../libs/toast";
import { formatDistance } from "date-fns";
import EmptyArt from "../ui/EmptyArt";
import PageContentSkeleton from "../common/PageContentSkeleton";

type Tx = {
  id: string;
  chainId: number;
  tokenSymbol: string;
  amountToken: number;
  approxFiat: number;
  currency: string;
  address: string;
  stripeStatus?: string;
  sendStatus?: "sent" | "cancelled" | "not_sent" | string;
  createdAt?: string;
  txHash?: string;
};

const StatusPill: React.FC<{ label: string; intent: "green" | "red" | "grey" | "white" }> = ({ label, intent }) => {
  const cls =
    intent === "green" ? "bg-white/15 text-white" :
    intent === "red" ? "bg-white/15 text-white" :
    intent === "grey" ? "bg-gray-600 text-white" :
    "bg-white text-black";
  return (
    <View className={`px-2 py-0.5 rounded-lg ${cls}`}>
      <Text className={`text-xs ${intent === 'white' ? 'text-black' : 'text-white'}`}>{label}</Text>
    </View>
  );
};

const DpayTransactions: React.FC = () => {
  const { t } = useTranslation();
  const [loading, setLoading] = React.useState<boolean>(true);
  const [items, setItems] = React.useState<Tx[]>([]);
  const [failed, setFailed] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  // "Show all" expands the list here instead of sending people to another site.
  const [limit, setLimit] = React.useState<number>(10);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setFailed(false);
      try {
        const res: any = await getDpayTnx({ page: 1, limit });
        const list: any[] = res?.data?.tnxs || res?.tnxs || res?.result || res?.data || [];
        const mapped: Tx[] = Array.isArray(list)
          ? list.slice(0, limit).map((tx: any, idx: number) => ({
              id: String(tx?.sessionId || tx?.id || idx),
              chainId: Number(tx?.chainId ?? 8453),
              tokenSymbol: String(tx?.tokenSymbol || 'DHB'),
              amountToken: Number(tx?.tokenReceived ?? tx?.approxTokensToReceive ?? 0) || 0,
              approxFiat: Number(tx?.amount ?? 0) || 0,
              currency: String(tx?.currency || 'USD').toUpperCase(),
              address: String(tx?.receiverAddress || tx?.address || ''),
              stripeStatus: tx?.status_stripe,
              sendStatus: tx?.tokenSendStatus,
              createdAt: tx?.createdAt || tx?.created_at,
              txHash: tx?.tokenSendTxnHash,
            }))
          : [];
        if (!cancelled) setItems(mapped);
      } catch (e) {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [limit, tries]);
  const showingAll = limit > 10;
  const onShowAll = React.useCallback(() => {
    setLimit(100);
  }, []);

  const renderItem = React.useCallback((tx: Tx) => {
    const stripeIntent: "green" | "red" | "grey" | "white" = (() => {
      const s = (tx.stripeStatus || '').toString().toLowerCase();
      if (s === 'succeeded' || s === 'complete') return 'green';
      if (s === 'processing' || s === 'pending' || s === 'requires_payment_method') return 'grey';
      if (s === 'failed' || s === 'canceled' || s === 'cancelled') return 'red';
      return 'white';
    })();
    const sendIntent: "green" | "red" | "grey" | "white" = tx.sendStatus === 'sent' ? 'green' : tx.sendStatus === 'not_sent' ? 'grey' : (tx.sendStatus ? 'red' : 'white');

    const iconSource = tx.chainId === 8453 ? baseIcon : tx.chainId === 56 ? bnbIcon : null;
    const onPress = () => {
      if (!tx.txHash) {
        toastError(t("dpay.noTxHash"));
        return;
      }
      const url = getTransactionLink(tx.chainId, tx.txHash);
      if (url) openInApp(url);
    };

    return (
      <TouchableOpacity
        key={tx.id}
        activeOpacity={0.85}
        onPress={onPress}
        className="flex-row items-center gap-3 border-b border-white/10 py-3"
      >
        {iconSource ? <Image source={iconSource} className="h-6 w-6" /> : null}
        <View className="flex-1">
          <Text className="text-white text-sm font-semibold">{tx.amountToken.toLocaleString()} {tokenLabel(tx.tokenSymbol?.toUpperCase())}</Text>
          <Text className="text-gray-400 text-xs">{formatDistance(tx.createdAt as string, new Date(), { addSuffix: true })}</Text>
        </View>
        {/* A finished payment says nothing; only one that waits or failed does. */}
        {tx.stripeStatus && stripeIntent !== "green" ? <StatusPill label={String(tx.stripeStatus).replace(/_/g, " ")} intent={stripeIntent} /> : null}
        {tx.sendStatus && sendIntent !== "green" ? <StatusPill label={String(tx.sendStatus).replace(/_/g, " ")} intent={sendIntent} /> : null}
        <Text className="text-gray-300 text-sm">{tx.approxFiat.toFixed(2)} {tx.currency}</Text>
      </TouchableOpacity>
    );
  }, [t]);

  return (
    <PageSection
      title={t("dpay.latestTransactions")}
      action={
        showingAll || items.length < 10 ? undefined : (
        <TouchableOpacity
          onPress={onShowAll}
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          className="px-3 py-1 rounded-lg bg-theme-neutrals-800 border border-theme-neutrals-700 flex-row items-center"
        >
          <Text className="text-white text-xs mr-1">{t("dpay.showAll")}</Text>
          <Ionicons name="chevron-down" size={14} color="#FFFFFF" />
        </TouchableOpacity>
        )
      }
    >
      {loading ? (
        <PageContentSkeleton section style={{ paddingHorizontal: 0 }} />
      ) : failed && items.length === 0 ? (
        <LoadErrorState compact onRetry={() => setTries((n) => n + 1)} />
      ) : items.length === 0 ? (
        <View className="items-center py-10">
          <EmptyArt icon="wallet" />
          <Text className="text-zinc-400 text-xs mt-3 text-center">
            {t("commandCentre.noTransactionsFound")}
          </Text>
        </View>
      ) : (
        items.map(renderItem)
      )}
    </PageSection>
  );
};

export default DpayTransactions;
