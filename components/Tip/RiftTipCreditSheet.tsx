import React, { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  buyRiftTipPack, sendRiftCreditTip, useRiftPackPrice, useRiftTipCredits,
} from "../../hooks/useRiftTipCredits";
import { newAppTokenKey } from "../../services/app-tokens.service";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";

export default function RiftTipCreditSheet({ visible, onClose, target }: {
  visible: boolean;
  onClose: () => void;
  target?: { to: string; tokenId?: number; commentId?: string; name?: string };
}) {
  const { t } = useTranslation();
  const wallet = useRiftTipCredits(visible);
  const data = wallet.data;
  const price = useRiftPackPrice(visible ? data?.pack.id : undefined);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const attempt = useRef<{ detail: string; key: string } | null>(null);
  const credits = Number(amount);
  const canTip = !!target && Number.isSafeInteger(credits) && credits > 0 && credits <= Math.min(data?.balance ?? 0, 100_000);

  async function perform(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch {
      setMessage(t("riftTipCredits.retry", { defaultValue: "Couldn’t complete this. Try again." }));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function buy() {
    if (!data || !price.data) return;
    void perform(async () => {
      const result = await buyRiftTipPack(data.pack.id, data.accountToken);
      if (result === "pending") {
        setMessage(t("riftTipCredits.pending", { defaultValue: "Apple is awaiting approval for this purchase." }));
      }
      if (result === "purchased") await wallet.refetch();
    });
  }

  function tip() {
    if (!canTip || !target || !wallet.environment) return;
    const environment = wallet.environment;
    const detail = JSON.stringify([environment, data?.accountToken, target.to, target.tokenId, target.commentId, credits]);
    if (attempt.current?.detail !== detail) attempt.current = { detail, key: newAppTokenKey() };
    const key = attempt.current.key;
    void perform(async () => {
      await sendRiftCreditTip({ environment, key, credits, to: target.to, tokenId: target.tokenId, commentId: target.commentId });
      attempt.current = null;
      setAmount("");
      setMessage(t("riftTipCredits.sent", { defaultValue: "Tip sent." }));
      await wallet.refetch();
    });
  }

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" scrollable>
      <View className="gap-4 p-5">
        <Text className="text-xl font-bold text-white">
          {target?.name
            ? t("riftTipCredits.tipTo", { defaultValue: "Tip {{name}}", name: target.name })
            : t("riftTipCredits.title", { defaultValue: "RIFT tip credits" })}
        </Text>
        {!wallet.signedIn ? (
          <Text className="text-white/70">{t("riftTipCredits.signIn", { defaultValue: "Sign in to use RIFT tip credits." })}</Text>
        ) : data ? (
          <>
            <Text className="text-white/80">
              {t("riftTipCredits.balance", { defaultValue: "{{amount}} credits available", amount: data.balance.toLocaleString() })}
            </Text>
            {!target && <Text className="text-white/70">
              {t("riftTipCredits.received", { defaultValue: "{{amount}} credits received as tips", amount: data.received.toLocaleString() })}
            </Text>}
            <Text className="text-sm text-white/70">
              {t("riftTipCredits.terms", { defaultValue: "Tip credits stay in Riftn. Purchased credits do not expire and cannot be withdrawn or converted into tokens." })}
            </Text>
            {target && <>
              <TextInput
                accessibilityLabel={t("riftTipCredits.amount", { defaultValue: "Tip amount" })}
                placeholder={t("riftTipCredits.amount", { defaultValue: "Tip amount" })}
                placeholderTextColor="#aaa"
                keyboardType="number-pad"
                value={amount}
                onChangeText={setAmount}
                editable={!busy}
                maxLength={6}
                className="rounded-xl bg-white/10 p-3 text-white"
              />
              <KitButton label={t("riftTipCredits.send", { defaultValue: "Send tip" })} disabled={!canTip || busy} onPress={tip} />
            </>}
            {price.data && <KitButton disabled={busy} onPress={buy} label={t("riftTipCredits.buy", {
              defaultValue: "Buy {{amount}} credits · {{price}}",
              amount: data.pack.credits.toLocaleString(), price: price.data,
            })} />}
            {!price.data && (price.isError || price.isSuccess) && (
              <KitButton variant="quiet" onPress={() => { void price.refetch(); }} label={t("riftTipCredits.retryPack", {
                defaultValue: "Reload Apple purchase options",
              })} />
            )}
          </>
        ) : (
          <Text className="text-white/70">
            {wallet.isError || wallet.environmentFailed
              ? t("riftTipCredits.unavailable", { defaultValue: "RIFT tip credits are currently unavailable." })
              : t("common.loading", { defaultValue: "Loading…" })}
          </Text>
        )}
        {!!message && <Text accessibilityLiveRegion="polite" className="text-white/80">{message}</Text>}
      </View>
    </GlassModal>
  );
}
