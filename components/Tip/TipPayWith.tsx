import { tokenLabel, tokenName } from '../../libs/token-label';
/**
 * "Pay with" for anything paid in tokens: tips, gifts, pay-per-view,
 * subscriptions. Mirror of web's TipPayWith.
 *
 * DHB stays the default and behaves exactly as before. When the Safe does not
 * hold enough DHB on Base, the richest other balance is picked instead — USDC
 * on Arc, ETH on Ethereum, anything on Base — and the sheet funds the tip from
 * it on send — Riftn Pay first, Uniswap as the fallback (see libs/tip-funding).
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ethers } from "ethers";
import Icon from "../ui/Icon";
import {
  TIP_CHAIN_NAMES,
  formatPayAmount,
  loadTipSources,
  planTipFunding,
  planUsesDpay,
  type TipFundingPlan,
  type TipFundingSource,
} from "../../libs/tip-funding";
import { fundingErrorText } from "../../libs/tip-funding-error";
import { directTipToken } from "../../libs/direct-tip-tokens";
import { Collapsible, CollapsibleChevron } from "../ui/Collapsible";

const DEHUB_COIN = require("../../assets/web-icons/dehub-coin.png");

const sameSource = (a: TipFundingSource | null, b: TipFundingSource | null) =>
  !!a && !!b && a.chainId === b.chainId && a.address.toLowerCase() === b.address.toLowerCase();

interface Props {
  visible: boolean;
  amountDhb: number;
  walletAddress?: string;
  value: TipFundingSource | null;
  onChange: (source: TipFundingSource | null) => void;
  /** Only other tokens: for a surface that already knows the DHB is short. */
  requireSource?: boolean;
  /**
   * Tips: offer only USDC/USDT the tip contract on `directChainId` takes as
   * they are, paid straight to the creator with no swap. The amount is then in
   * that token, so nothing is picked for the tipper — switching the unit under
   * a typed amount would turn 5,000 DHB into 5,000 USDC.
   */
  direct?: boolean;
  directChainId?: number | null;
  /** Display only. Null means the app balance is unavailable, undefined uses the wallet. */
  tokenBalance?: number | null;
  recipientName?: string;
  /** Starts as one quiet line, "Pay with another coin", that opens the list. */
  quiet?: boolean;
}

function TipPayWith({ visible, amountDhb, walletAddress, value, onChange, requireSource = false, direct = false, directChainId, tokenBalance, recipientName, quiet = false }: Props) {
  const { t, i18n } = useTranslation();
  const [sources, setSources] = useState<TipFundingSource[]>([]);
  const [dhbOnBase, setDhbOnBase] = useState<bigint>(0n);
  const [open, setOpen] = useState(false);
  const userPicked = useRef(false);

  useEffect(() => {
    if (!visible || !walletAddress) return;
    userPicked.current = false;
    let cancelled = false;
    loadTipSources(walletAddress)
      .then(r => {
        if (cancelled) return;
        setSources(direct ? r.sources.filter(s => s.chainId === directChainId && !!directTipToken(s)) : r.sources);
        setDhbOnBase(r.dhbOnBase);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [visible, walletAddress, direct, directChainId]);

  const dhbHeld = useMemo(() => Number(ethers.utils.formatUnits(dhbOnBase.toString(), 18)), [dhbOnBase]);
  const short = requireSource || (amountDhb > 0 && amountDhb > dhbHeld);
  useEffect(() => {
    if (userPicked.current || direct) return;
    if (short && !value && sources.length) onChange(sources[0]);
    if (!short && value) onChange(null);
  }, [short, sources, value, onChange]);

  const [debounced, setDebounced] = useState(amountDhb);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(amountDhb), 600);
    return () => clearTimeout(id);
  }, [amountDhb]);

  const [plan, setPlan] = useState<TipFundingPlan | null>(null);
  const [planError, setPlanError] = useState<unknown>(null);
  const [quoting, setQuoting] = useState(false);
  useEffect(() => {
    setPlan(null);
    setPlanError(null);
    if (direct || !value || !walletAddress || !(debounced > 0)) return;
    let cancelled = false;
    setQuoting(true);
    planTipFunding({ source: value, amountDhb: debounced, dhbOnBase, walletAddress })
      .then(p => { if (!cancelled) setPlan(p); })
      .catch(e => { if (!cancelled) setPlanError(e ?? new Error("")); })
      .finally(() => { if (!cancelled) setQuoting(false); });
    return () => { cancelled = true; };
  }, [value?.chainId, value?.address, debounced, walletAddress, dhbOnBase]);

  // Number formatting is slow on Hermes and this re-renders on every digit
  // typed into the amount, so each label is worked out once per value.
  // A dollar figure beside the coin amount, so 0.0018 ETH reads as roughly $5.
  const payUsd = useMemo(
    () => plan && plan.kind !== "none" && plan.payUsd
      ? new Intl.NumberFormat(i18n.language?.replace('_', '-'), { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(plan.payUsd)
      : null,
    [plan, i18n.language],
  );
  const tokenLabelAmount = tokenBalance === null ? null : (tokenBalance ?? dhbHeld).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const sourceUsdLabels = useMemo(
    () => sources.map(s => s.usd.toLocaleString(undefined, { maximumFractionDigits: 2 })),
    [sources],
  );

  if (!sources.length && !value) return null;

  const pick = (source: TipFundingSource | null) => {
    userPicked.current = true;
    onChange(source);
    setOpen(false);
  };
  const payAmount = plan ? formatPayAmount(plan) : null;

  if (quiet && !value && !open) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.7}
        hitSlop={6}
        onPress={() => setOpen(true)}
        style={styles.quietRow}
      >
        <Text style={styles.quietText}>{t("tip.payOther", "Pay with another coin")}</Text>
        <Icon name="ChevronRight" size={14} color="#F9FBFF" />
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.box}>
      <TouchableOpacity style={styles.row} onPress={() => setOpen(o => !o)} activeOpacity={0.7}>
        <Text style={styles.label}>{t("tip.payWith", "Pay with")}</Text>
        <View style={styles.selected}>
          {!value && <Image source={DEHUB_COIN} style={styles.coin} resizeMode="contain" />}
          <Text style={styles.selectedText} numberOfLines={1}>
            {value ? `${value.symbol} · ${TIP_CHAIN_NAMES[value.chainId] ?? ""}` : tokenLabel()}
          </Text>
          <CollapsibleChevron open={open} size={16} color="rgba(255,255,255,0.5)" />
        </View>
      </TouchableOpacity>

      {value && direct ? (
        <View style={styles.quote}>
          <Text style={styles.quoteText}>
            {recipientName
              ? t("tip.payDirect", "Sent straight to {{name}} in {{symbol}} on {{chain}}. No swap.", {
                name: recipientName, symbol: value.symbol, chain: TIP_CHAIN_NAMES[value.chainId] ?? "",
              })
              : t("tip.payDirectNoName", "Sent straight to the creator in {{symbol}} on {{chain}}. No swap.", {
                symbol: value.symbol, chain: TIP_CHAIN_NAMES[value.chainId] ?? "",
              })}
          </Text>
        </View>
      ) : value ? (
        <View style={styles.quote}>
          {quoting ? (
            <View style={styles.quoteRow}>
              <ActivityIndicator size="small" color="rgba(255,255,255,0.5)" />
              <Text style={styles.quoteMuted}>{t("tip.payQuoting", "Getting the best price…")}</Text>
            </View>
          ) : planError ? (
            <Text style={styles.quoteError}>{fundingErrorText(t as any, planError)}</Text>
          ) : payAmount && plan && plan.kind !== "none" ? (
            <Text style={styles.quoteText}>
              {t("tip.payQuote", "≈ {{amount}} {{symbol}} on {{chain}}", {
                amount: payAmount, symbol: plan.source.symbol, chain: TIP_CHAIN_NAMES[plan.source.chainId] ?? "",
              })}
              {payUsd ? <Text style={styles.quoteUsd}> (~{payUsd})</Text> : null}
              <Text style={styles.quoteMuted}>
                {" · "}
                {planUsesDpay(plan)
                  ? plan.kind === "bridge"
                    ? t("tip.payViaBridgeDpay", "Moved to Base and paid to Riftn Pay, tokens arrive in about a minute")
                    : t("tip.payViaDpay", "Paid to Riftn Pay, tokens arrive in about 30s")
                  : plan.kind === "bridge"
                    ? t("tip.payViaBridge", "Swapped to tokens on Uniswap, arrives in ~{{seconds}}s", { seconds: Math.max(2, plan.fillSeconds) })
                    : t("tip.payViaSwap", "Swapped to tokens on Uniswap")}
              </Text>
            </Text>
          ) : null}
        </View>
      ) : null}

      <Collapsible open={open}>
        <ScrollView style={styles.list} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          {!requireSource && (
            <TouchableOpacity style={[styles.item, !value && styles.itemActive]} onPress={() => pick(null)}>
              <Image source={DEHUB_COIN} style={styles.coin} resizeMode="contain" />
              <Text style={styles.itemText}>{tokenName()}</Text>
              <Text style={styles.itemValue}>{tokenLabelAmount}</Text>
            </TouchableOpacity>
          )}
          {sources.map((s, i) => (
            <TouchableOpacity
              key={`${s.chainId}:${s.address}`}
              style={[styles.item, sameSource(s, value) && styles.itemActive]}
              onPress={() => pick(s)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.itemText}>{s.symbol}</Text>
                <Text style={styles.itemChain}>{TIP_CHAIN_NAMES[s.chainId]}</Text>
              </View>
              <Text style={styles.itemValue}>${sourceUsdLabels[i]}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </Collapsible>
    </View>
  );
}

// Skipped when the sheet around it re-renders with nothing new for this row.
export default React.memo(TipPayWith);

const styles = StyleSheet.create({
  quietRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 40,
    marginTop: 4,
  },
  quietText: {
    color: "#F9FBFF",
    fontSize: 13,
    fontWeight: "600",
  },
  box: { borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "rgba(255,255,255,0.05)", marginTop: 12 },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 10 },
  label: { fontSize: 12, color: "rgba(255,255,255,0.6)" },
  selected: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  selectedText: { color: "#fff", fontSize: 14, fontWeight: "500", flexShrink: 1 },
  coin: { width: 22, height: 22 },
  quote: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.10)", paddingHorizontal: 12, paddingVertical: 8 },
  quoteRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  quoteText: { fontSize: 11, lineHeight: 16, color: "rgba(255,255,255,0.7)" },
  quoteMuted: { fontSize: 11, color: "rgba(255,255,255,0.45)" },
  quoteUsd: { fontSize: 11, color: "rgba(255,255,255,0.9)" },
  quoteError: { fontSize: 11, lineHeight: 16, color: "rgba(252,211,77,0.9)" },
  list: { maxHeight: 220, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.10)" },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 9 },
  itemActive: { backgroundColor: "rgba(255,255,255,0.07)" },
  itemText: { flex: 1, color: "#fff", fontSize: 14 },
  itemChain: { color: "rgba(255,255,255,0.6)", fontSize: 11 },
  itemValue: { color: "rgba(255,255,255,0.5)", fontSize: 12 },
});

/** What the send button says while a tip is being funded from another token. */
export function tipStageLabel(
  t: (key: string, fallback: string, vars?: Record<string, unknown>) => string,
  stage: import("../../libs/tip-funding").TipFundingStage,
  source: TipFundingSource,
): string {
  const vars = { symbol: source.symbol, chain: TIP_CHAIN_NAMES[source.chainId] ?? "" };
  switch (stage) {
    case "approve": return t("tip.stageApprove", "Approving {{symbol}}…", vars);
    case "bridge": return t("tip.stageBridge", "Sending {{symbol}} from {{chain}}…", vars);
    case "arriving": return t("tip.stageArriving", "Arriving on Base, usually a few seconds…");
    case "pay": return t("tip.stagePay", "Paying Riftn Pay with {{symbol}}…", vars);
    case "delivering": return t("tip.stageDelivering", "Riftn Pay is sending your tokens…");
    case "swap": return t("tip.stageSwap", "Buying tokens on Uniswap…");
    default: return t("tip.payQuoting", "Getting the best price…");
  }
}
