/**
 * The older way to fill the ads balance, kept for when the app balance is off:
 * send tokens on-chain to the ads treasury, then hand the transaction to the
 * `ads-topup` edge function, which checks it itself and credits USD at the live
 * price. The transfer goes through writeContractAA, so smart wallets keep gas
 * sponsorship and outside wallets still work.
 */
import React, { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { ethers } from "ethers";
import { useTranslation } from "react-i18next";
import { ChainId, DHB_ADDRESSESS } from "../../config/constants";
import { useERC20Contract } from "../../hooks/use-web3";
import { useTopUpCredit } from "../../hooks/useAds";
import { useTokenPrices } from "../../hooks/useStores";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { getAppTokensConfig } from "../../services/app-tokens.service";
import { supabase } from "../../services/supabase";
import { coversAdTransfer } from "../../libs/adPayment";
import { writeContractAA } from "../../libs/aa.write";
import { toastError } from "../../libs/toast";
import { KitButton } from "../page/PageKit";
import { AdChoice, adStyles } from "./AdsParts";

/** Same treasury the AI credits / paywalls pay into (see ads-topup edge fn). */
const ADS_TREASURY = "0xbf3039b0bb672b268e8384e30d81b1e6a8a43b2c";
const DHB_BASE = DHB_ADDRESSESS[ChainId.BASE_MAINNET];
const TOPUP_PRESETS = [25, 100, 500];

export function ChainTopUp({ onPaid }: { onPaid?: () => void }) {
  const { t } = useTranslation();
  const [topUpAmount, setTopUpAmount] = useState<number>(100);
  const [buying, setBuying] = useState(false);
  const topUp = useTopUpCredit();
  const tokenContract = useERC20Contract(DHB_BASE);
  const { data: prices } = useTokenPrices();
  const dhbPrice = prices?.DHB ?? 0;

  const dhbForTopUp = dhbPrice > 0 ? Math.ceil(topUpAmount / dhbPrice) : 0;

  const handleTopUp = useCallback(async () => {
    if (!tokenContract) {
      toastError(t("ads.walletNotReady"));
      return;
    }
    if (dhbPrice <= 0 || dhbForTopUp <= 0) {
      toastError(t("ads.priceUnavailable"));
      return;
    }
    setBuying(true);
    try {
      if (!DIGITAL_PURCHASES_ENABLED) throw new Error(t("ads.topUpFailed"));
      const config = await getAppTokensConfig();
      if (config?.enabled !== false) throw new Error(t("ads.topUpFailed"));
      const { data: settlement, error } = await supabase.functions.invoke("ads-topup", { body: { quote: true } });
      if (error || !coversAdTransfer(config.enabled, ADS_TREASURY, dhbForTopUp, topUpAmount, settlement)) {
        throw new Error(t("ads.priceUnavailable"));
      }
      const amountWei = ethers.utils.parseUnits(String(dhbForTopUp), 18);

      try {
        const signerAddr = await tokenContract.signer?.getAddress?.();
        const bal = await tokenContract.balanceOf(signerAddr);
        if (bal && bal.lt(amountWei)) {
          toastError(t("ads.insufficientBalance"));
          return;
        }
      } catch {
        /* advisory only */
      }

      const res = await writeContractAA(
        tokenContract,
        "transfer",
        [ADS_TREASURY, amountWei],
        { context: "Ads balance top-up" },
      );

      let txHash = res.hash ?? "";
      try {
        const receipt = await res.wait(1);
        if (receipt?.status === 0) {
          toastError(t("ads.transferReverted"));
          return;
        }
        txHash = txHash || receipt?.transactionHash || "";
      } catch {
        /* confirmation timed out; still submit the hash for verification */
      }

      if (!txHash) {
        toastError(t("ads.noTransactionHash"));
        return;
      }
      const credit = await topUp.mutateAsync(txHash);
      if (credit?.ok !== true || !(Number(credit.usdCredited) > 0)) throw new Error(t("ads.topUpFailed"));
      onPaid?.();
    } catch (err: any) {
      const msg = String(err?.message || err || t("ads.topUpFailed"));
      if (msg.includes("user rejected") || msg.includes("cancelled")) {
        toastError(t("ads.transactionCancelled"));
      } else {
        toastError(msg.slice(0, 120));
      }
    } finally {
      setBuying(false);
    }
  }, [tokenContract, dhbPrice, dhbForTopUp, topUpAmount, topUp, onPaid, t]);

  const busy = buying || topUp.isPending;
  return (
    <View style={adStyles.form}>
      <AdChoice<number> label={t("ads.addCredit")} value={topUpAmount} onChange={setTopUpAmount} disabled={busy}
        options={TOPUP_PRESETS.map((value) => ({ id: value, label: `$${value}` }))} />
      <KitButton label={busy ? t("ads.paying") : dhbForTopUp > 0 ? t("ads.payDhb", { amount: dhbForTopUp.toLocaleString() }) : t("ads.loadingPrice")}
        disabled={busy || dhbForTopUp <= 0} onPress={() => void handleTopUp()} />
      <Text style={adStyles.muted}>{t("ads.topUpExplanation")}</Text>
    </View>
  );
}
