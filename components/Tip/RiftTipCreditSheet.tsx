import React, { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  buyRiftTipPack, sendRiftCreditTip, useRiftPackPrice, useRiftTipCredits,
} from "../../hooks/useRiftTipCredits";
import { newAppTokenKey } from "../../services/app-tokens.service";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { tokensWord } from "../../libs/token-label";

/**
 * The tip sheet of an iPhone build from before Token packs. What it sells
 * and spends is kept in its own balance on the server, but there is one
 * currency: every tip sent from here is paid on as Tokens, so this sheet says
 * Tokens like every other one.
 */
export default function RiftTipCreditSheet({ visible, onClose, target, onSent }: {
  visible: boolean;
  onClose: () => void;
  target?: { to: string; tokenId?: number; commentId?: string; requestId?: string; requestCommentId?: string; chatMessageId?: string; name?: string };
  /** The tip went through, in Tokens. */
  onSent?: (tokens: number) => void;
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
    const detail = JSON.stringify([environment, data?.accountToken, target.to, target.tokenId, target.commentId, target.requestId, target.requestCommentId, target.chatMessageId, credits]);
    if (attempt.current?.detail !== detail) attempt.current = { detail, key: newAppTokenKey() };
    const key = attempt.current.key;
    void perform(async () => {
      await sendRiftCreditTip({ environment, key, credits, to: target.to, tokenId: target.tokenId, commentId: target.commentId, requestId: target.requestId, requestCommentId: target.requestCommentId, chatMessageId: target.chatMessageId });
      attempt.current = null;
      setAmount("");
      setMessage(t("riftTipCredits.sent", { defaultValue: "Tip sent." }));
      onSent?.(credits);
      await wallet.refetch();
    });
  }

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" scrollable>
      <View className="gap-4 p-5">
        <Text className="text-lg font-bold text-white">
          {target?.name
            ? t("riftTipCredits.tipTo", { defaultValue: "Tip {{name}}", name: target.name })
            : tokensWord()}
        </Text>
        {!wallet.signedIn ? (
          <Text className="text-white/70">{t("riftTipCredits.signIn", { defaultValue: "Sign in to send a tip." })}</Text>
        ) : data ? (
          <>
            <Text className="text-white/80">
              {t("riftTipCredits.balance", { defaultValue: "{{amount}} tokens available", amount: data.balance.toLocaleString() })}
            </Text>
            <Text className="text-sm text-white/70">
              {t("tokenStore.terms", { defaultValue: "Tokens are for use inside Riftn: tips, unlocks, the shop and more. They are not cryptocurrency, do not expire and can’t be cashed out." })}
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
                className="rounded-[12px] border border-white/10 bg-white/5 p-3 text-white"
              />
              <KitButton label={t("riftTipCredits.send", { defaultValue: "Send tip" })} disabled={!canTip || busy} onPress={tip} />
            </>}
            {price.data && <KitButton disabled={busy} onPress={buy} label={t("riftTipCredits.buy", {
              defaultValue: "Buy {{amount}} tokens · {{price}}",
              amount: data.pack.credits.toLocaleString(), price: price.data,
            })} />}
            {!price.data && (price.isError || price.isSuccess) && (
              <KitButton variant="quiet" onPress={() => { void price.refetch(); }} label={t("riftTipCredits.retryPack", {
                defaultValue: "Reload Apple purchase options",
              })} />
            )}
          </>
        ) : wallet.isError || wallet.environmentFailed ? (
          <Text className="text-white/70">
            {t("tokenStore.unavailable", { defaultValue: "Tokens can’t be bought right now. Try again later." })}
          </Text>
        ) : (
          <PageContentSkeleton section shape="controls" count={2} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
        )}
        {!!message && <Text accessibilityLiveRegion="polite" className="text-white/80">{message}</Text>}
      </View>
    </GlassModal>
  );
}
