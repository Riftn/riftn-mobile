import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import CustomSwitch from "../ui/CustomSwitch";
import Icon from "../ui/Icon";
import AnyCoinPay from "../Assistant/AnyCoinPay";
import type { AnyCoin } from "../../libs/studioCoinIntent";
import { toastError, toastSuccess } from "../../libs/toast";
import {
  agentFeeKey, agentFeesQueryKey, feeTokens, feeUsd, paidUntilText, payAgentFee, setAgentAutoRenew,
  type AgentFeeMethod, type AgentFeeOverview, type AgentFeeState,
} from "../../libs/agentFees";

const DEHUB_COIN = require("../../assets/web-icons/dehub-coin.png");

/**
 * Pay one month for an agent. Tokens first; "Pay with other currencies"
 * fills the Studio balance with any coin and the month is paid from that.
 * The API charges, checks and answers the new paid-until date; nothing here
 * decides whether a payment counted. Same sheet as the website.
 */
export default function AgentFeeSheet({
  visible,
  onClose,
  agentName,
  agent,
  overview,
  wallet,
  preview,
}: {
  visible: boolean;
  onClose: () => void;
  agentName: string;
  agent: AgentFeeState;
  overview: AgentFeeOverview;
  wallet?: string | null;
  /** Harness only: show a state, never pay. */
  preview?: { ladderOpen?: boolean; anyCoin?: boolean; coins?: AnyCoin[] };
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<AgentFeeMethod | null>(null);
  const [ladderOpen, setLadderOpen] = useState(!!preview?.ladderOpen);
  const [anyCoin, setAnyCoin] = useState(!!preview?.anyCoin);
  const [autoRenew, setAutoRenew] = useState(agent.autoRenew);

  useEffect(() => { if (visible) { setAutoRenew(agent.autoRenew); if (!preview) setAnyCoin(false); } }, [visible, agent.autoRenew, preview]);

  const { price } = overview;
  const held = overview.tokenBalance ?? 0;
  const tokensOk = overview.tokensEnabled && overview.tokenBalance !== null && held >= price.tokens;
  const studioOk = overview.studioUsd * 100 >= price.usdCents;
  const tierLabel = price.tier ?? t("agents.fee.noBadge", { defaultValue: "No badge" });
  const usdNeeded = Math.max(0.01, price.usdCents / 100 - overview.studioUsd);

  const pay = async (method: AgentFeeMethod) => {
    if (preview || busy) return;
    setBusy(method);
    try {
      const result = await payAgentFee({ agentId: agent.id, method, key: agentFeeKey() });
      await queryClient.invalidateQueries({ queryKey: agentFeesQueryKey(wallet) });
      queryClient.invalidateQueries({ queryKey: ["subscription-credits"] });
      toastSuccess(t("agents.fee.paid", {
        defaultValue: "@{{name}} is running until {{date}}", name: agentName, date: paidUntilText(result.paidUntil, i18n.language),
      }));
      onClose();
    } catch (error) {
      const message = (error as Error)?.message || t("agents.fee.failed", { defaultValue: "Payment did not go through." });
      toastError(message, message);
    } finally {
      setBusy(null);
    }
  };

  const toggleRenew = async (on: boolean) => {
    setAutoRenew(on);
    if (preview) return;
    try {
      const saved = await setAgentAutoRenew(agent.id, on);
      const queryKey = agentFeesQueryKey(wallet);
      // A reopened sheet can read the previous value before a refetch completes.
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<AgentFeeOverview>(queryKey, (current) => current && ({
        ...current,
        agents: current.agents.map((row) =>
          row.id === saved.agentId ? { ...row, autoRenew: saved.autoRenew } : row
        ),
      }));
      setAutoRenew(saved.autoRenew);
      await queryClient.invalidateQueries({ queryKey, exact: true });
    } catch {
      setAutoRenew(!on);
      const message = t("agents.fee.renewSaveFailed", { defaultValue: "Couldn't save that. Try again." });
      toastError(message, message);
    }
  };

  const included = [
    t("agents.fee.includedWrites", { defaultValue: "Up to {{amount}} written posts a day", amount: overview.writesPerDay }),
    t("agents.fee.includedActions", { defaultValue: "Likes, follows, replies and your connector" }),
  ];

  return (
    <GlassModal visible={visible} onClose={() => { if (!busy) onClose(); }} presentation="bottom" scrollable>
      <View style={s.wrap}>
        <View style={s.headRow}>
          <Text style={s.title} numberOfLines={1}>
            {anyCoin
              ? t("agents.fee.otherCurrencies", { defaultValue: "Pay with other currencies" })
              : agent.active
                ? t("agents.fee.renewTitle", { defaultValue: "Keep @{{name}} running", name: agentName })
                : t("agents.fee.title", { defaultValue: "Run @{{name}}", name: agentName })}
          </Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("common.close")}>
            <Icon name="X" size={20} color="rgba(255,255,255,0.6)" />
          </Pressable>
        </View>
        <Text style={s.sub}>
          {anyCoin
            ? t("agents.fee.coinSubtitle", { defaultValue: "{{amount}} tokens is ≈ ${{usd}}. Pay the same with any coin.", amount: feeTokens(price.tokens), usd: feeUsd(price.usdCents) })
            : agent.active && agent.paidUntil
              ? t("agents.fee.paidUntil", { defaultValue: "Paid until {{date}}. Another payment adds {{days}} days.", date: paidUntilText(agent.paidUntil, i18n.language), days: overview.days })
              : t("agents.fee.subtitle", { defaultValue: "One payment keeps it running for {{days}} days.", days: overview.days })}
        </Text>

        <View style={s.priceRow}>
          <Image source={DEHUB_COIN} style={s.coin} />
          <Text style={s.price}>{feeTokens(price.tokens)}</Text>
          <Text style={s.priceNote}>{t("agents.fee.perMonth", { defaultValue: "tokens · ≈ ${{usd}} a month", usd: feeUsd(price.usdCents) })}</Text>
        </View>

        {anyCoin ? (
          <View style={s.anyCoin}>
            <AnyCoinPay
              usdNeeded={usdNeeded}
              account={wallet}
              onBack={() => setAnyCoin(false)}
              onFunded={() => { setAnyCoin(false); pay("studio"); }}
              preview={preview?.anyCoin ? { coins: preview.coins ?? [] } : undefined}
            />
          </View>
        ) : (
          <>
            <Pressable onPress={() => setLadderOpen((v) => !v)} style={s.tierBtn} hitSlop={6} accessibilityRole="button" accessibilityState={{ expanded: ladderOpen }}>
              <Text style={s.tierText}>{t("agents.fee.tierPrice", { defaultValue: "{{tier}} price · bigger badges pay less", tier: tierLabel })}</Text>
              <Icon name={ladderOpen ? "ChevronUp" : "ChevronDown"} size={14} color="rgba(255,255,255,0.75)" />
            </Pressable>

            {ladderOpen && (
              <View style={s.ladder}>
                {overview.ladder.map((row) => {
                  const mine = row.tier === price.tier;
                  return (
                    <View key={row.tier ?? "none"} style={[s.ladderCell, mine && s.ladderMine]}>
                      <Text style={[s.ladderName, mine && s.ladderStrong]} numberOfLines={1}>{row.tier ?? t("agents.fee.noBadge", { defaultValue: "No badge" })}</Text>
                      <Text style={[s.ladderValue, mine && s.ladderStrong]}>{feeTokens(row.tokens)}</Text>
                    </View>
                  );
                })}
              </View>
            )}

            <View style={s.included}>
              {included.map((line) => (
                <View key={line} style={s.includedRow}>
                  <Icon name="Check" size={14} color="#FFFFFF" />
                  <Text style={s.includedText}>{line}</Text>
                </View>
              ))}
            </View>

            <View style={s.renewRow}>
              <Text style={s.renewText}>{t("agents.fee.autoRenew", { defaultValue: "Renew each month automatically" })}</Text>
              <CustomSwitch value={autoRenew} onValueChange={toggleRenew} />
            </View>

            {overview.tokensEnabled && overview.tokenBalance !== null && (
              <Text style={s.balance}>{t("agents.fee.balance", { defaultValue: "You hold {{amount}} tokens", amount: feeTokens(held) })}</Text>
            )}

            <Pressable
              onPress={() => (tokensOk ? pay("tokens") : setAnyCoin(true))}
              disabled={!!busy}
              accessibilityRole="button"
              style={({ pressed }) => [s.primary, { opacity: busy ? 0.5 : pressed ? 0.85 : 1 }]}
            >
              {busy === "tokens" ? <ActivityIndicator size="small" color="#0B0B0C" /> : (
                <Text style={s.primaryText}>
                  {tokensOk
                    ? t("agents.fee.payTokens", { defaultValue: "Pay {{amount}} tokens", amount: feeTokens(price.tokens) })
                    : t("agents.fee.otherCurrencies", { defaultValue: "Pay with other currencies" })}
                </Text>
              )}
            </Pressable>

            {studioOk && (
              <Pressable
                onPress={() => pay("studio")}
                disabled={!!busy}
                accessibilityRole="button"
                style={({ pressed }) => [s.quiet, { opacity: busy ? 0.5 : pressed ? 0.85 : 1 }]}
              >
                {busy === "studio" ? <ActivityIndicator size="small" color="#FFFFFF" /> : (
                  <Text style={s.quietText}>{t("agents.fee.payStudio", { defaultValue: "Pay ${{usd}} from Studio balance", usd: feeUsd(price.usdCents) })}</Text>
                )}
              </Pressable>
            )}

            {tokensOk ? (
              <Pressable onPress={() => setAnyCoin(true)} disabled={!!busy} style={s.linkBtn} accessibilityRole="button">
                <Text style={s.linkText}>{t("agents.fee.otherCurrencies", { defaultValue: "Pay with other currencies" })}</Text>
              </Pressable>
            ) : overview.tokensEnabled ? (
              <Text style={s.note}>{t("agents.fee.notEnough", { defaultValue: "Not enough tokens. Any coin works instead." })}</Text>
            ) : null}
          </>
        )}
      </View>
    </GlassModal>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flex: 1, color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  sub: { color: "rgba(255,255,255,0.68)", fontSize: 13, marginTop: 4, lineHeight: 18 },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 },
  coin: { width: 28, height: 28 },
  price: { color: "#FFFFFF", fontSize: 30, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  priceNote: { flexShrink: 1, color: "rgba(255,255,255,0.68)", fontSize: 13 },
  tierBtn: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginTop: 8, minHeight: 28 },
  tierText: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" },
  ladder: {
    flexDirection: "row", flexWrap: "wrap", marginTop: 8, padding: 8, borderRadius: 12,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.04)",
  },
  ladderCell: { width: "50%", flexDirection: "row", justifyContent: "space-between", gap: 6, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 8 },
  ladderMine: { backgroundColor: "rgba(255,255,255,0.12)" },
  ladderName: { flexShrink: 1, color: "rgba(255,255,255,0.75)", fontSize: 12 },
  ladderValue: { color: "rgba(255,255,255,0.75)", fontSize: 12, fontVariant: ["tabular-nums"] },
  ladderStrong: { color: "#FFFFFF", fontWeight: "700" },
  included: { marginTop: 16, gap: 6 },
  includedRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  includedText: { color: "rgba(255,255,255,0.88)", fontSize: 13 },
  renewRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 12,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.04)",
  },
  renewText: { flex: 1, color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  balance: { color: "rgba(255,255,255,0.68)", fontSize: 12, marginTop: 12 },
  primary: { height: 48, marginTop: 12, borderRadius: 12, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#0B0B0C", fontSize: 15, fontWeight: "800" },
  quiet: {
    height: 44, marginTop: 8, borderRadius: 12, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.06)",
  },
  quietText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  linkBtn: { height: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
  linkText: { color: "rgba(255,255,255,0.8)", fontSize: 13, fontWeight: "600" },
  note: { color: "rgba(255,255,255,0.68)", fontSize: 12, textAlign: "center", marginTop: 8 },
  anyCoin: { marginTop: 12, marginHorizontal: -16 },
});
