import React, { useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { GIFT_TIERS, type GiftTierSpec } from "../../config/gift-tiers";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { APP_TOKENS_QUERY_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { formatCompactNumber } from "../../libs";
import { refusedByServer } from "../../libs/chat-token-pay";
import { groupGiftLine } from "../../libs/group-gift";
import { toastError } from "../../libs/toast";
import { ScreenNames } from "../../navigation/ScreenNames";
import { newAppTokenKey } from "../../services/app-tokens.service";
import { cancelGroupGift, sendGroupGift } from "../../services/group-gifts.service";
import { CoinAmount } from "../common/TokenAmount";
import { KitButton } from "../page/PageKit";
import GiftPicture from "../Tip/GiftPicture";
import TipPages from "../Tip/TipPages";
import { SheetScrollView } from "../ui/DraggableSheet";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import BuyTokensSheet from "../Wallet/BuyTokensSheet";
import { groupGiftKey } from "./GroupGiftCard";

const COIN = require("../../assets/web-icons/dehub-coin.png");
const TIERS = [...GIFT_TIERS].reverse();
const MAX_PEOPLE = 100;
const show = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });

/** Drop a gift in a group chat: pick it, say how many people share it, send. */
export default function GroupGiftSheet({ communityId, walletAddress, post, onClose }: {
  communityId: string;
  walletAddress: string;
  /** Puts the gift's line in the chat. Rejects when the chat refuses it. */
  post: (line: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const { data: account } = useAppTokens();
  const [tier, setTier] = useState<GiftTierSpec>(TIERS[0]);
  const [people, setPeople] = useState(5);
  const [sending, setSending] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  // One key until the server has answered, so a lost reply never pays twice.
  const attempt = useRef<{ of: string; key: string } | null>(null);

  const balance = account ? Number(account.balance) : null;
  const short = balance !== null && balance < tier.min;
  const step = (by: number) => setPeople((now) => Math.min(MAX_PEOPLE, Math.max(1, now + by)));

  // Android opens the wallet's Buy tab, the App Store build sells through Apple only.
  const getTokens = () => {
    if (!DIGITAL_PURCHASES_ENABLED) return setBuyOpen(true);
    onClose();
    navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" });
  };

  const send = async () => {
    if (sending) return;
    setSending(true);
    const of = `${tier.key}:${people}`;
    if (attempt.current?.of !== of) attempt.current = { of, key: newAppTokenKey() };
    let id: string | null = null;
    try {
      const { gift } = await sendGroupGift(walletAddress, { communityId, tier: tier.key, amount: String(tier.min), people, key: attempt.current.key });
      attempt.current = null;
      id = gift.id;
      queryClient.setQueryData(groupGiftKey(id, walletAddress), gift);
      await post(groupGiftLine(t("groupGift.line", { amount: show(tier.min), count: people, defaultValue_one: "Gift: {{amount}} Tokens for {{count}} person", defaultValue_other: "Gift: {{amount}} Tokens for {{count}} people" }), id));
      onClose();
    } catch (err) {
      if (id) {
        // The chat said why. The gift never got there, so its Tokens come back.
        void cancelGroupGift(id).catch(() => undefined).finally(() => queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] }));
        onClose();
      } else {
        if (refusedByServer(err)) attempt.current = null;
        toastError(t("groupGift.sendFailed", { defaultValue: "Couldn't send the gift. Try again." }));
      }
    } finally {
      setSending(false);
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
    }
  };

  if (buyOpen) return <BuyTokensSheet open onClose={() => setBuyOpen(false)} />;

  return (
    <GlassModal visible onClose={() => { if (!sending) onClose(); }} presentation="bottom" maxHeight="88%">
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>{communityId === "global" ? t("groupGift.titleChat", { defaultValue: "Gift for the chat" }) : t("groupGift.title", { defaultValue: "Gift for the group" })}</Text>
        {balance !== null && <CoinAmount amount={show(Math.floor(balance))} size={14} style={styles.balance} />}
      </View>
      <SheetScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}>
        <TipPages width={width - 32} tiles={(tileWidth) => TIERS.map((one) => {
          const on = one.key === tier.key;
          const cost = formatCompactNumber(one.min);
          return (
            <Pressable key={one.key} onPress={() => setTier(one)} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${t(`liveGift.tier.${one.key}`, { defaultValue: one.name })}, ${cost}`} style={styles.tile}>
              {/* The fill sits inside: themes repaint a button's own background. */}
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 12 }, on && styles.tileOn]} />
              <GiftPicture tierKey={one.key} emoji={one.emoji} amount={cost} coin={COIN} size={Math.min(tileWidth - 8, 96)} />
            </Pressable>
          );
        })} />
        <View style={styles.row}>
          <Text style={styles.label}>{t("groupGift.people", { defaultValue: "How many people" })}</Text>
          <Pressable onPress={() => step(-1)} disabled={people <= 1} accessibilityRole="button" accessibilityLabel={t("groupGift.fewer", { defaultValue: "Fewer people" })}
            style={[styles.step, people <= 1 && styles.off]}>
            <Icon name="Minus" size={18} color="#FFFFFF" />
          </Pressable>
          <TextInput value={people ? String(people) : ""} keyboardType="number-pad" returnKeyType="done" maxLength={3}
            accessibilityLabel={t("groupGift.people", { defaultValue: "How many people" })}
            onChangeText={(v) => setPeople(Math.min(MAX_PEOPLE, Number(v.replace(/\D/g, "")) || 0))} onBlur={() => step(0)}
            style={styles.number} />
          <Pressable onPress={() => step(1)} disabled={people >= MAX_PEOPLE} accessibilityRole="button" accessibilityLabel={t("groupGift.more", { defaultValue: "More people" })}
            style={[styles.step, people >= MAX_PEOPLE && styles.off]}>
            <Icon name="Plus" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
        <View style={[styles.row, { paddingVertical: 12 }]}>
          <Text style={styles.label}>{t("groupGift.each", { defaultValue: "Each person gets" })}</Text>
          <CoinAmount amount={show(tier.min / Math.max(1, people))} size={14} style={styles.each} />
        </View>
        <Text style={styles.back}>{t("groupGift.back", { defaultValue: "Shares nobody takes come back to you after 24 hours." })}</Text>
      </SheetScrollView>
      <View style={[styles.foot, { paddingBottom: bottom ? 4 : 16 }]}>
        {short ? (
          <KitButton label={t("jackpotPage.getTokens", { defaultValue: "Get tokens" })} onPress={getTokens} />
        ) : (
          <KitButton label={t("groupGift.send", { defaultValue: "Send gift" })} disabled={sending || !people} onPress={() => void send()}
            icon={sending ? <ActivityIndicator size="small" color="#A1A1AA" /> : undefined} />
        )}
      </View>
    </GlassModal>
  );
}

const LINE = "rgba(255,255,255,0.1)";
const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  title: { flexShrink: 1, color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  balance: { color: "#A1A1AA", fontSize: 14 },
  tile: { alignItems: "center", paddingTop: 4, paddingBottom: 6 },
  tileOn: { backgroundColor: "rgba(255,255,255,0.12)" },
  row: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 56, borderTopWidth: 1, borderTopColor: LINE },
  label: { flex: 1, color: "#FFFFFF", fontSize: 14 },
  step: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.45 },
  number: { width: 48, height: 44, padding: 0, textAlign: "center", color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  each: { color: "#FFFFFF", fontSize: 14 },
  back: { borderTopWidth: 1, borderTopColor: LINE, paddingTop: 12, color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  foot: { borderTopWidth: 1, borderTopColor: LINE, paddingHorizontal: 16, paddingTop: 12 },
});
