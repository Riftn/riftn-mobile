import { shortDay, shortDayTime } from '../../libs/date.util';
import { TokenText, TokenWord } from "../common/TokenAmount";
import { personHandle, someone } from "../../libs/person-name";
import { tokenSlot, tokensWord } from "../../libs/token-label";
import React, { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, TextInput, ActivityIndicator, Image, Linking, Keyboard } from "react-native";
import Animated, { Easing, FadeInDown, ReduceMotion, ZoomIn } from "react-native-reanimated";
import Icon from "../ui/Icon";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { getMySubscriptions, setSubscriptionRenewal, type Subscription } from "../../services/subscription.service";
import GlassModal from "../ui/GlassModal";
import AccentButtonGradient, { useKeyInk } from "../ui/AccentButtonGradient";
import { DhbCoin } from "../common/DhbCoin";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { HIDDEN_BALANCE, useBalanceHidden } from "../../libs/balancePrivacy";
import { getAvatarUrl } from "../../libs/misc";
import { APP_TOKENS_QUERY_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { useUser } from "../../context/AuthContext";
import { useBannedAccount } from "../../hooks/useBannedAccount";
import PageContentSkeleton from "../common/PageContentSkeleton";
import {
  findAppTokenRecipient, getOlderAppTokenEntries, newAppTokenKey, sendAppTokens,
  type AppTokenEntry, type AppTokenPerson,
} from "../../services/app-tokens.service";
import { KitButton } from "../page/PageKit";
import LoadErrorState from "../ui/LoadErrorState";
import { toastError } from "../../libs/toast";

/**
 * App tokens: DHB held on Riftn, not on a chain. The send sheet moves app
 * tokens to another account and never touches a chain; the history sheet
 * shows the balance and every movement. Mirrors web AppTokens.tsx.
 */

const fmt = (amount: string | number) =>
  Number(amount).toLocaleString(undefined, { maximumFractionDigits: 6 });

function personName(p?: AppTokenPerson) {
  return p ? personHandle(p, someone()) : "";
}

export const AppTokenSendSheet: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const keyInk = useKeyInk();
  const queryClient = useQueryClient();
  const { data } = useAppTokens(open);
  const user = useUser();
  const { isBanned } = useBannedAccount();
  const walletAddress = user?.walletAddress || user?.address;
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const amountInput = useRef<TextInput>(null);
  const [recipient, setRecipient] = useState<AppTokenPerson | null>(null);
  const [looking, setLooking] = useState(false);
  const [sending, setSending] = useState(false);
  const [step, setStep] = useState<"details" | "review" | "sent">("details");
  const [receipt, setReceipt] = useState<{ balance: string; to: AppTokenPerson; amount: string } | null>(null);
  const [sendError, setSendError] = useState("");
  const inFlight = useRef(false);
  // One key per attempt: kept across a retry of the same send, replaced once it lands.
  const keyRef = useRef(newAppTokenKey());

  const balance = Number(data?.balance ?? 0);
  const value = Number(amount);
  const tooMuch = !!data && value > balance;
  const canSend = !!data && !data.held && !!recipient && !looking && /^\d+(\.\d{1,6})?$/.test(amount) && value >= 1 && !tooMuch;
  const remaining = (Math.round(balance * 1_000_000) - Math.round(value * 1_000_000)) / 1_000_000;
    const stepTitle = step === "review" ? t("appTokens.reviewTransfer", "Review transfer")
    : step === "sent" ? t("appTokens.transferComplete", "Transfer complete")
    : t("appTokens.sendTitle");

  useEffect(() => {
    setRecipient(null);
    setLooking(false);
    const text = to.trim();
    if (text.length < 2) return;
    let cancelled = false;
    setLooking(true);
    const timer = setTimeout(async () => {
      try {
        const found = await findAppTokenRecipient(text);
        if (!cancelled) setRecipient(found);
      } catch {
        if (!cancelled) setRecipient(null);
      } finally {
        if (!cancelled) setLooking(false);
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [to]);

  // A changed send is a new send, so it gets a new key.
  useEffect(() => { keyRef.current = newAppTokenKey(); }, [to, amount, note]);

  const close = () => {
    if (inFlight.current) return;
    setStep("details");
    setReceipt(null);
    setSendError("");
    onClose();
  };

  const send = async () => {
    if (!recipient || inFlight.current || step !== "review") return;
    inFlight.current = true;
    setSending(true);
    setSendError("");
    try {
      const result = await sendAppTokens({ to: recipient.address, amount, key: keyRef.current, purpose: "transfer", note: note.trim() || undefined });
      setReceipt({ ...result, amount });
      setStep("sent");
      setTo("");
      setAmount("");
      setNote("");
      setShowNote(false);
      const queryKey = [APP_TOKENS_QUERY_KEY, walletAddress?.toLowerCase() ?? null];
      queryClient.setQueryData<typeof data>(queryKey, current => current ? { ...current, balance: result.balance } : current);
      void queryClient.invalidateQueries({ queryKey });
    } catch (err: any) {
      const code = err?.code;
      setSendError(
        code === "INSUFFICIENT" ? t("appTokens.errorInsufficient")
          : code === "RATE_LIMIT" ? t("appTokens.errorRateLimit")
          : code === "NO_RECIPIENT" ? t("appTokens.errorNoRecipient")
          : code === "SELF" ? t("appTokens.errorSelf")
          : code === "WALLET_HELD" ? t("banned.held")
          : err?.message || t("appTokens.errorGeneric"),
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return (
    <GlassModal visible={open} onClose={close} presentation="bottom" scrollable dismissible={!sending}>
      <View className="gap-4 px-5 pb-4 pt-2">
        <Text accessibilityRole="header" className="text-lg font-bold text-white">{stepTitle}</Text>
        {step === "details" && <>
        <View>
          <Text className="text-white text-base font-semibold mb-2">{t("appTokens.to")}</Text>
          <TextInput
            placeholder={t("appTokens.toPlaceholder")}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            placeholderTextColor="#8B8D90"
            value={to}
            onChangeText={value => { setRecipient(null); setTo(value); }}
            accessibilityLabel={t("appTokens.to")}
            returnKeyType="next"
            onSubmitEditing={() => amountInput.current?.focus()}
            className="border border-white/10 bg-white/5 rounded-[12px] px-3 h-12 text-white text-base"
          />
          {looking ? (
            <Text className="text-xs text-white/60 mt-2">{t("appTokens.looking")}</Text>
          ) : recipient ? (
            <View className="flex-row items-center gap-2 mt-2">
              {recipient.avatarImageUrl
                ? <Image source={{ uri: getAvatarUrl(recipient.avatarImageUrl, 24) }} className="w-6 h-6 rounded" />
                : <Icon name="User" size={22} color="#aaa" />}
              <Text className="text-sm text-white" numberOfLines={1}>{recipient.displayName || personName(recipient)}</Text>
              {!!recipient.displayName && <Text className="text-xs text-white/60" numberOfLines={1}>{personName(recipient)}</Text>}
            </View>
          ) : to.trim().length >= 2 ? (
            <Text className="text-xs text-white/60 mt-2">{t("appTokens.errorNoRecipient")}</Text>
          ) : null}
        </View>
        <View>
          <View className="flex-row items-center justify-between mb-2">
            <Text className="text-base text-white">{t("appTokens.amount")}</Text>
            <View className="flex-row items-center gap-2">
              <Text className="text-xs text-white/60">{t("appTokens.available", { amount: data ? fmt(balance) : "—" })}</Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => setAmount(data?.balance ?? "0")} className="min-h-[44px] justify-center px-2">
                <Text className="text-sm font-semibold text-white">{t("staking.max", "Max")}</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TextInput
            ref={amountInput}
            keyboardType="decimal-pad"
            accessibilityLabel={t("appTokens.amount")}
            placeholder="0"
            placeholderTextColor="#8B8D90"
            value={amount}
            onChangeText={(v) => setAmount(sanitizeAmountInput(v, 6))}
            className="border border-white/10 bg-white/5 rounded-[12px] px-3 h-12 text-white text-base"
          />
          {tooMuch && <Text className="text-xs text-white/80 mt-1">{t("appTokens.errorInsufficient")}</Text>}
          {value > 0 && value < 1 && <Text className="mt-1 text-xs text-white/60">{t("appTokens.minimumTransfer", "Minimum transfer is 1 token.")}</Text>}
          {isBanned ? null : showNote ? <TextInput
            accessibilityLabel={t("appTokens.notePlaceholder")}
            placeholder={t("appTokens.notePlaceholder")}
            placeholderTextColor="#8B8D90"
            value={note}
            maxLength={140}
            onChangeText={setNote}
            className="border border-white/10 bg-white/5 rounded-[12px] px-3 h-12 text-white text-base mt-3"
          /> : (
            <TouchableOpacity accessibilityRole="button" onPress={() => setShowNote(true)} className="min-h-[44px] self-start justify-center">
              <Text className="text-sm text-white/65">{t("appTokens.addNote", "Add a note")}</Text>
            </TouchableOpacity>
          )}
        </View>
        {data?.held && <Text className="text-sm text-white/75">{t("banned.held")}</Text>}
        <AccentButtonGradient inked>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !canSend }}
            disabled={!canSend} onPress={() => { Keyboard.dismiss(); setSendError(""); setStep("review"); }}
            className={`min-h-[52px] flex-row items-center justify-center gap-2 ${!canSend ? "opacity-60" : ""}`}>
            <Text className="font-semibold" style={{ color: keyInk }}>{t("appTokens.reviewTransfer", "Review transfer")}</Text>
            <Icon name="ArrowRight" size={18} color={keyInk} />
          </TouchableOpacity>
        </AccentButtonGradient>
        </>}

        {step === "review" && recipient && <>
          <View className="items-center gap-2 py-2">
            {recipient.avatarImageUrl
              ? <Image source={{ uri: getAvatarUrl(recipient.avatarImageUrl, 44) }} className="h-11 w-11 rounded-full" />
              : <Icon name="User" size={39} color="#aaa" />}
            <Text className="text-center text-3xl font-semibold text-white">{fmt(amount)} <TokenWord size={26} /></Text>
            <Text className="text-center text-sm text-white/65">{recipient.displayName || personName(recipient)}{recipient.displayName && recipient.username ? " · " + personName(recipient) : ""}</Text>
          </View>
          {!!note.trim() && <Text className="text-sm text-white/65">{note.trim()}</Text>}
          <Text className="text-sm text-white/65"><TokenText text={t("appTokens.balanceAfterSend", { amount: fmt(remaining), symbol: tokenSlot(), defaultValue: "After sending: {{amount}} {{symbol}}" })} /></Text>
          {!!sendError && <Text accessibilityRole="alert" className="text-sm text-red-300">{sendError}</Text>}
          <AccentButtonGradient inked>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: sending, busy: sending }} disabled={sending}
              onPress={() => void send()} className="min-h-[52px] flex-row items-center justify-center gap-2">
              {sending && <ActivityIndicator color={keyInk} />}
              <Text className="font-semibold" style={{ color: keyInk }}>{sending ? t("wallet.sending") : t("appTokens.sendButton")}</Text>
            </TouchableOpacity>
          </AccentButtonGradient>
          <TouchableOpacity accessibilityRole="button" disabled={sending} onPress={() => setStep("details")}
            className="min-h-[44px] items-center justify-center">
            <Text className="font-semibold text-white/70">{t("common.edit", "Edit")}</Text>
          </TouchableOpacity>
        </>}

        {step === "sent" && receipt && (
          <Animated.View entering={FadeInDown.duration(230).reduceMotion(ReduceMotion.System)} className="gap-4 py-3">
            <Animated.View entering={ZoomIn.duration(280).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
              className="h-[76px] w-[76px] items-center justify-center self-center rounded-full border border-emerald-400/25 bg-emerald-400/15">
              <Icon name="Check" size={41} color="#6ee7b7" />
            </Animated.View>
            <View accessibilityLiveRegion="polite" className="items-center gap-1">
              <Text className="text-center text-3xl font-semibold text-white">{fmt(receipt.amount)} <TokenWord size={26} /></Text>
              <Text className="text-center text-sm text-white/65">{t("appTokens.sent", { amount: fmt(receipt.amount), name: personName(receipt.to) })}</Text>
            </View>
            <Text className="text-center text-sm text-white/65">{t("appTokens.available", { amount: fmt(receipt.balance) })}</Text>
            <AccentButtonGradient inked>
              <TouchableOpacity accessibilityRole="button" onPress={close} className="min-h-[52px] items-center justify-center">
                <Text className="font-semibold" style={{ color: keyInk }}>{t("common.done", "Done")}</Text>
              </TouchableOpacity>
            </AccentButtonGradient>
          </Animated.View>
        )}
      </View>
    </GlassModal>
  );
};

function EntryRow({ entry }: { entry: AppTokenEntry }) {
  const { t } = useTranslation();
  const amountsHidden = useBalanceHidden();
  const who = personName(entry.counterparty);
  const receipt = entry.receipt;
  const url = receipt && /^0x[a-fA-F0-9]{40}$/.test(receipt.contract) && /^[1-9][0-9]{0,77}$/.test(receipt.id)
    ? `https://bscscan.com/nft/${receipt.contract}/${receipt.id}` : null;
  const label = {
    opening: t("appTokens.kindOpening"),
    send: entry.purpose === "group_gift" ? t("groupGift.title")
      : entry.purpose === "dao" ? t("dao.title") : t("appTokens.kindSent", { name: who }),
    // Held tokens that came back read as a refund, not as money from a person.
    receive: entry.purpose === "linked_wallet" ? t("linkedWallets.movedIn", "Linked wallet")
      : entry.purpose?.endsWith("_refund") ? t("appTokens.kindRefund") : t("appTokens.kindReceived", { name: who }),
    spend: entry.purpose === "group_boost" ? t("boost.history", { defaultValue: "Group boost" })
      : entry.purpose === "mint_storage" ? t("mintStorage.year")
      : entry.purpose === "live_captions" ? t("stages.subtitles")
      : entry.purpose === "square_tip" ? t("square.tipRow", "Tip in Town Hall Square")
      : entry.purpose === "platform_fee" ? t("appTokens.kindFee", { defaultValue: "Riftn fee" }) : t("appTokens.kindSpent"),
    refund: t("appTokens.kindRefund"),
    deposit: t("appTokens.kindDeposit"),
    adjust: t("appTokens.kindAdjust"),
    reward: entry.purpose === "depin_reward"
      ? t("appTokens.kindReward", "Storage node reward")
      : t("appTokens.kindEarned", "Earned on Riftn"),
    stake: t("appTokens.kindStaked", "Staked"),
    unstake: t("appTokens.kindUnstaked", "Unstaked"),
  }[entry.kind];
  const positive = !entry.amount.startsWith("-");
  return (
    <View className="flex-row items-center justify-between gap-3 py-2.5 border-b border-white/5">
      <View className="flex-1 min-w-0">
        <Text className="text-sm text-white" numberOfLines={1}>{label}</Text>
        <Text className="text-[11px] text-white/50" numberOfLines={1}>
          {shortDayTime(entry.at)}{entry.note ? ` · ${entry.note}` : ""}
        </Text>
        {url && (
          <TouchableOpacity accessibilityRole="link" className="min-h-[44px] justify-center"
            onPress={() => { void Linking.openURL(url).catch(() => undefined); }}>
            <Text className="text-sm text-white underline">{t("postInfo.viewOnExplorer", { explorer: "BscScan" })}</Text>
          </TouchableOpacity>
        )}
      </View>
      <Text className={`text-sm font-medium ${positive ? "text-emerald-400" : "text-white"}`}>
        {amountsHidden ? HIDDEN_BALANCE : `${positive ? "+" : "−"}${fmt(entry.amount.replace("-", ""))}`} <DhbCoin />
      </Text>
    </View>
  );
}

/** How many movements the server sends at a time. */
const HISTORY_PAGE = 30;

/** Everything before the first page, a page at a time. Starts over when the newest movement changes. */
function useOlderEntries(first: AppTokenEntry[] | undefined) {
  const newest = first?.[0]?.at;
  const [older, setOlder] = useState<{ newest?: string; rows: AppTokenEntry[]; done: boolean }>({ rows: [], done: false });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const mine = older.newest === newest ? older : { newest, rows: [], done: false };
  const entries = [...(first ?? []), ...mine.rows];
  const more = !mine.done && (first?.length ?? 0) >= HISTORY_PAGE;
  const loadMore = async () => {
    const last = entries[entries.length - 1];
    if (!last || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const rows = await getOlderAppTokenEntries(last.at);
      setOlder({ newest, rows: [...mine.rows, ...rows], done: rows.length < HISTORY_PAGE });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  return { entries, more, loading, failed, loadMore };
}

export const AppTokenHistorySheet: React.FC<{ open: boolean; onClose: () => void; onSend?: () => void }> = ({ open, onClose, onSend }) => {
  const { t } = useTranslation();
  const amountsHidden = useBalanceHidden();
  const { data, isLoading, refetch } = useAppTokens(open);
  const history = useOlderEntries(data?.entries);
  const user = useUser();
  const wallet = user?.walletAddress || user?.address;
  const [savingRenewal, setSavingRenewal] = useState(false);
  const renewals = useQuery({
    queryKey: ["subscription-renewals", wallet],
    queryFn: getMySubscriptions,
    enabled: open && !!wallet,
    retry: false,
  });
  const changeRenewal = async (sub: Subscription) => {
    setSavingRenewal(true);
    try {
      const saved = await setSubscriptionRenewal(sub, !sub.autoRenew);
      if (saved.autoRenew !== !sub.autoRenew) throw new Error();
    } catch {
      toastError(t("notifications.muteFailed"));
    } finally {
      await renewals.refetch();
      setSavingRenewal(false);
    }
  };
  return (
    <GlassModal visible={open} onClose={onClose} presentation="bottom" scrollable>
      <View className="p-5 gap-4">
        <Text className="text-white font-bold text-lg">{tokensWord()}</Text>
        <View>
          <Text className="text-2xl font-bold text-white">{amountsHidden ? HIDDEN_BALANCE : data ? fmt(data.balance) : "—"} <TokenWord size={22} /></Text>
          {Number(data?.staked) > 0 && (
            <Text className="text-sm text-white/70 mt-2">{t("appTokens.stakedBalance", { amount: amountsHidden ? HIDDEN_BALANCE : fmt(data?.staked ?? "0"), defaultValue: "{{amount}} staked" })}</Text>
          )}
        </View>
        {onSend && (
          <TouchableOpacity disabled={data?.held} onPress={() => { onClose(); onSend(); }} className={`h-11 rounded-xl bg-theme-neutrals-700 flex-row items-center justify-center gap-2 ${data?.held ? "opacity-50" : ""}`}>
            <Icon name="ArrowUp" size={16} color="#fff" />
            <Text className="text-white font-semibold">{t("assets.send")}</Text>
          </TouchableOpacity>
        )}
        {data?.held && <Text className="text-sm text-white/75">{t("banned.held")}</Text>}
        {renewals.data?.filter(s => s.isActive && s.renewalTokens && s.renewalMonths).map(sub => (
          <SwitchLine key={sub.id} className="flex-row items-center gap-3">
            <View className="flex-1">
              <Text className="text-white">{sub.plan?.name} · {shortDay(sub.endDate)}</Text>
              <Text className="text-white/75">{t("subscriptions.renewEvery", {
                amount: fmt(sub.renewalTokens!), days: sub.renewalMonths === 12 ? 365 : sub.renewalMonths! * 30,
              })}</Text>
            </View>
            <CustomSwitch value={!!sub.autoRenew} disabled={savingRenewal}
              accessibilityLabel={t("subscriptions.renewSetting")} onValueChange={() => void changeRenewal(sub)} />
          </SwitchLine>
        ))}
        {renewals.isLoadingError && !!data && <LoadErrorState compact onRetry={renewals.refetch} />}
        <Text className="text-[15px] font-semibold text-white">{t("appTokens.history")}</Text>
        {isLoading ? <PageContentSkeleton section count={4} style={{ paddingHorizontal: 0 }} /> : data?.entries?.length ? (
          <View>
            {history.entries.map((e, i) => <EntryRow key={`${e.at}-${i}`} entry={e} />)}
            {history.failed ? <LoadErrorState compact onRetry={history.loadMore} /> : history.more ? (
              <KitButton variant="quiet" label={t("common.loadMore")} disabled={history.loading} onPress={() => void history.loadMore()} style={{ marginTop: 12 }} />
            ) : null}
          </View>
        ) : !data ? (
          <LoadErrorState compact onRetry={() => { void refetch(); if (renewals.isLoadingError) void renewals.refetch(); }} />
        ) : (
          <Text className="text-sm text-white/60">{t("appTokens.noHistory")}</Text>
        )}
      </View>
    </GlassModal>
  );
};
