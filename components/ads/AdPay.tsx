/** Add to the ads balance from the app balance. $ buys Tokens first. */
import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import BuyDhbSheet from "../Dpay/BuyDhbSheet";
import { TokenAmount } from "../common/TokenAmount";
import { KitButton } from "../page/PageKit";
import { APP_TOKENS_QUERY_KEY, useAppTokens, useAppTokensConfig } from "../../hooks/useAppTokens";
import { MIN_PAY_USD, TOKENS_PER_USD } from "../../libs/adsManager";
import { adTransfer, forgetTransfer, paidForAds, type AdTransfer } from "../../libs/adPayment";
import { useUser } from "../../context/AuthContext";
import { useAdPayWith } from "../../libs/adsPrefs";
import { toastError, toastSuccess } from "../../libs/toast";
import { newAppTokenKey, topUpAdsWithAppTokens } from "../../services/app-tokens.service";
import { AdChoice, adStyles } from "./AdsParts";
import { ChainTopUp } from "./ChainTopUp";

const AMOUNTS = [5, 10, 25, 50, 100];
const whole = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 0 });

interface Props { need?: number; onPaid: () => void; onBusy?: (busy: boolean) => void; onLater?: () => void }
type StoreOrder = { wallet: string; usd: number };

export function AdPay(props: Props) {
  const { t } = useTranslation();
  const config = useAppTokensConfig();
  if (config.isLoading) return <PageContentSkeleton section shape="controls" count={2} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />;
  if (config.data?.enabled) return <TokenPay {...props} open={config.data.adsTopup === true} />;
  return (
    <View style={adStyles.form}>
      <ChainTopUp onPaid={props.onPaid} />
      {props.onLater ? <KitButton variant="quiet" label={t("ads.payLater")} onPress={props.onLater} /> : null}
    </View>
  );
}

function TokenPay({ need, onPaid, onBusy, onLater, open }: Props & { open: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: account, refetch } = useAppTokens();
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase();
  const [payWith, setPayWith] = useAdPayWith();
  const least = Math.max(MIN_PAY_USD, Math.ceil(need ?? 25));
  const [amount, setAmount] = useState(least);
  const [buying, setBuying] = useState<StoreOrder | null>(null);
  const [checking, setChecking] = useState(false);
  const purchase = useRef<{ order: StoreOrder; delivered: boolean } | null>(null);
  const sending = useRef(false);
  const currentWallet = useRef(wallet);
  currentWallet.current = wallet;
  useEffect(() => () => { purchase.current = null; }, [wallet, amount, open]);
  const options = need ? [...new Set([least, ...AMOUNTS.filter((value) => value > least)])] : AMOUNTS;
  const have = account ? Number(account.balance) : null;
  const tokens = amount * TOKENS_PER_USD;
  const short = have === null ? 0 : Math.max(0, Math.ceil(tokens - have));
  const pay = useMutation({
    mutationFn: ({ usd, key }: AdTransfer) => topUpAdsWithAppTokens({ usd, key }),
    onSuccess: (done, input) => {
      void queryClient.invalidateQueries({ queryKey: ["ads"] });
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
      if (currentWallet.current !== input.wallet) return;
      if (!paidForAds(input, done)) {
        if (done.state === "pending") toastSuccess(t("ads.payPending"));
        else toastError(null, t("ads.loadFailed"));
        return;
      }
      forgetTransfer(input);
      toastSuccess(t("ads.payAdded", { amount: `$${done.usd}` }));
      onPaid();
    },
    onError: (error: any, input) => {
      const status = Number(error?.status ?? error?.response?.status ?? 0);
      if (status === 402 || status === 409) forgetTransfer(input);
      toastError(error, t("ads.loadFailed"));
    },
    onSettled: () => { sending.current = false; },
  });
  const busy = checking || pay.isPending;
  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);
  const send = () => {
    if (!wallet || currentWallet.current !== wallet || sending.current) return;
    sending.current = true;
    pay.mutate(adTransfer(wallet, amount, newAppTokenKey));
  };
  const buy = () => {
    if (!wallet || purchase.current || sending.current) return;
    const order = { wallet, usd: amount };
    purchase.current = { order, delivered: false };
    setBuying(order);
  };
  const closeBuy = () => {
    if (buying && buying === purchase.current?.order && !purchase.current.delivered) purchase.current = null;
    setBuying(active => active === buying ? null : active);
  };
  const bought = async () => {
    const order = buying;
    if (!order || order !== purchase.current?.order || purchase.current.delivered || order.wallet !== wallet || order.usd !== amount) return;
    purchase.current.delivered = true;
    setChecking(true);
    try {
      const fresh = await refetch();
      if (order !== purchase.current?.order || currentWallet.current !== wallet) return;
      if (!fresh.isSuccess) toastError(fresh.error, t("ads.loadFailed"));
      else if (Number(fresh.data.balance) >= tokens) send();
    } finally {
      if (purchase.current?.order === order) purchase.current = null;
      setChecking(false);
    }
  };

  if (!open) {
    return (
      <View style={adStyles.form}>
        <View>
          <Text style={adStyles.strong}>{t("stores.tokensSoon")}</Text>
          <Text style={adStyles.muted}>{t("stores.tokensSoonHint")}</Text>
        </View>
        {onLater ? <KitButton variant="quiet" label={t("ads.payLater")} onPress={onLater} /> : null}
      </View>
    );
  }
  return (
    <View style={adStyles.form}>
      <AdChoice segment grow label={t("ads.payWith")} value={payWith} onChange={setPayWith} disabled={busy}
        options={[{ id: "tokens", label: t("ads.payTokens") }, { id: "usd", label: t("ads.payUsd") }]} />
      <AdChoice label={t("ads.addToBalance")} value={amount} onChange={setAmount} disabled={busy}
        options={options.map((value) => ({ id: value, label: payWith === "tokens" ? whole(value * TOKENS_PER_USD) : `$${value}` }))} />
      <View style={adStyles.between}>
        <Text style={adStyles.strong}>{t("stores.yourBalance")}</Text>
        {have === null ? <Text style={adStyles.muted}>...</Text> : <TokenAmount amount={whole(have)} size={14} style={adStyles.strong} />}
      </View>
      {payWith === "usd" ? <Text style={adStyles.muted}>{t("ads.payNote")}</Text> : null}
      {short > 0 || payWith === "usd" ? (
        <>
          {short > 0 && payWith === "tokens" ? <Text style={adStyles.muted}>{t("stores.needMoreTokens", { amount: whole(short) })}</Text> : null}
          <KitButton label={busy ? t("ads.paying") : payWith === "tokens" ? t("ads.payAnotherWay") : t("ads.getTokens")} disabled={busy || have === null} onPress={buy} />
        </>
      ) : (
        <KitButton label={busy ? t("ads.paying") : t("ads.payAmountTokens", { amount: whole(tokens) })} disabled={busy || have === null} onPress={send} />
      )}
      {onLater ? <KitButton variant="quiet" label={t("ads.payLater")} disabled={busy} onPress={onLater} /> : null}
      <BuyDhbSheet visible={!!buying} atLeast={short || tokens} onClose={closeBuy} onDelivered={() => void bought()} />
    </View>
  );
}
