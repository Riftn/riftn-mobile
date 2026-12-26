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
import { useAdPayWith } from "../../libs/adsPrefs";
import { toastError, toastSuccess } from "../../libs/toast";
import { newAppTokenKey, topUpAdsWithAppTokens } from "../../services/app-tokens.service";
import { AdChoice, adStyles } from "./AdsParts";
import { ChainTopUp } from "./ChainTopUp";

const AMOUNTS = [5, 10, 25, 50, 100];
const whole = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 0 });

interface Props { need?: number; onPaid: () => void; onBusy?: (busy: boolean) => void; onLater?: () => void }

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
  const [payWith, setPayWith] = useAdPayWith();
  const least = Math.max(MIN_PAY_USD, Math.ceil(need ?? 25));
  const [amount, setAmount] = useState(least);
  const [buying, setBuying] = useState(false);
  // Buying pays the ad by itself, so nobody has to come back and press Pay.
  const bought = async () => {
    const { data: fresh } = await refetch();
    if (Number(fresh?.balance ?? 0) >= tokens) send();
  };
  const options = need ? [...new Set([least, ...AMOUNTS.filter((value) => value > least)])] : AMOUNTS;
  const have = account ? Number(account.balance) : null;
  const tokens = amount * TOKENS_PER_USD;
  const short = have === null ? 0 : Math.max(0, Math.ceil(tokens - have));
  // One key per amount, so a retry after a lost answer never pays twice.
  const key = useRef<{ amount: number; key: string } | null>(null);
  const pay = useMutation({
    mutationFn: (input: { usd: number; key: string }) => topUpAdsWithAppTokens(input),
    onSuccess: (done) => {
      key.current = null;
      void queryClient.invalidateQueries({ queryKey: ["ads"] });
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
      toastSuccess(done.state === "pending" ? t("ads.payPending") : t("ads.payAdded", { amount: `$${done.usd}` }));
      onPaid();
    },
    onError: (error: any) => {
      // A firm answer frees the key. No answer keeps it for the next try.
      const status = Number(error?.status ?? error?.response?.status ?? 0);
      if (status >= 400 && status < 500) key.current = null;
      toastError(error, t("ads.loadFailed"));
    },
  });
  const busy = pay.isPending;
  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);
  const send = () => {
    if (key.current?.amount !== amount) key.current = { amount, key: newAppTokenKey() };
    pay.mutate({ usd: amount, key: key.current!.key });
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
          <KitButton label={busy ? t("ads.paying") : payWith === "tokens" ? t("ads.payAnotherWay") : t("ads.getTokens")} disabled={busy || have === null} onPress={() => setBuying(true)} />
        </>
      ) : (
        <KitButton label={busy ? t("ads.paying") : t("ads.payAmountTokens", { amount: whole(tokens) })} disabled={busy || have === null} onPress={send} />
      )}
      {onLater ? <KitButton variant="quiet" label={t("ads.payLater")} disabled={busy} onPress={onLater} /> : null}
      <BuyDhbSheet visible={buying} atLeast={short || tokens} onClose={() => setBuying(false)} onDelivered={() => void bought()} />
    </View>
  );
}
