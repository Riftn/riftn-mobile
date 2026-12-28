import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useUser } from "../../context/AuthContext";
import { refreshFanBadge } from "../../hooks/useFanBadge";
import { APP_TOKENS_QUERY_KEY, APP_TOKEN_STAKING_STATS_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { useDraftState } from "../../hooks/useDraftState";
import {
  moveAppTokenStake, newAppTokenKey, type AppTokenStakeRequest, type AppTokensAccount,
} from "../../services/app-tokens.service";
import { FIELD_TEXT } from "../../theme/inputs";
import { KitButton, useKitColors } from "../page/PageKit";
import PageContentSkeleton from "../common/PageContentSkeleton";

/** `unstakeOnly`: a banned account may take its tokens out, not put more in. */
export function AppTokenStaking({ unstakeOnly = false }: { unstakeOnly?: boolean }) {
  const user = useUser();
  const address = (user?.walletAddress || user?.address)?.toLowerCase();
  return address ? <StakingForm key={address} address={address} unstakeOnly={unstakeOnly} /> : null;
}

type Phase = "idle" | "pouring" | "done" | "failed";
const SLOW_MS = 900;
const DONE_MS = 1800;

/** Exact token amounts with thousands separators. Money keeps every digit. */
function tokens(value: string | number): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 6 }) : String(value);
}

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled?.().then(v => { if (live) setReduce(!!v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", v => setReduce(!!v));
    return () => { live = false; sub?.remove?.(); };
  }, []);
  return reduce;
}

/** Rolls a number to its new value instead of jumping. Shows 2 decimals while moving, the exact value at rest. */
function RollingNumber({ value, still, style }: { value: string; still: boolean; style?: object }) {
  const [shown, setShown] = useState(value);
  const from = useRef(Number(value));
  useEffect(() => {
    const target = Number(value);
    if (still || !Number.isFinite(target) || from.current === target) { from.current = target; setShown(value); return; }
    const a = from.current;
    const start = Date.now();
    let raf = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - start) / 650);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      setShown(p < 1 ? (a + (target - a) * e).toFixed(2) : value);
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = target; };
  }, [value, still]);
  return <Text numberOfLines={1} style={[{ fontSize: 24, fontWeight: "700", color: "#FFFFFF", fontVariant: ["tabular-nums"] }, style]}>{tokens(shown)}</Text>;
}

function StakingForm({ address, unstakeOnly }: { address: string; unstakeOnly: boolean }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const reduceMotion = useReduceMotion();
  const { data, isPending, isError, refetch } = useAppTokens();
  const queryClient = useQueryClient();
  const [draft, setPending] = useDraftState<AppTokenStakeRequest | null>("app-token-stake-request", null);
  // A stake left over from before the ban would only be refused.
  const pending = unstakeOnly && draft?.direction === "stake" ? null : draft;
  const [direction, setDirection] = useState<AppTokenStakeRequest["direction"]>(pending?.direction ?? (unstakeOnly ? "unstake" : "stake"));
  const [amount, setAmount] = useState(pending?.amount ?? "");
  const [phase, setPhase] = useState<Phase>(pending ? "failed" : "idle");
  const [slow, setSlow] = useState(false);
  const [doneLabel, setDoneLabel] = useState("");
  const [message, setMessage] = useState(pending ? t("staking.unconfirmed", "Couldn't confirm with Riftn. Try again. It won't stake twice.") : "");
  const [buttonWidth, setButtonWidth] = useState(0);
  const [segWidth, setSegWidth] = useState(0);
  const sending = useRef(false);
  const pour = useRef(new Animated.Value(0)).current;
  const seg = useRef(new Animated.Value(direction === "unstake" ? 1 : 0)).current;
  const balance = data?.balance ?? "0";
  const staked = data?.staked ?? "0";
  const max = direction === "stake" ? balance : staked;
  const numeric = /^\d+(\.\d{1,6})?$/.test(amount);
  const valid = !data?.held && numeric && Number(amount) > 0 && Number(amount) <= Number(max);
  const over = numeric && Number(amount) > Number(max);
  const stakeLabel = t("staking.appStake", "Stake");
  const unstakeLabel = t("staking.appUnstake", "Unstake");
  const action = direction === "stake" ? stakeLabel : unstakeLabel;
  const accent = c.activeBg === "#FFFFFF" ? "rgba(255,255,255,0.28)" : c.activeBg;

  useEffect(() => {
    Animated.timing(seg, { toValue: direction === "unstake" ? 1 : 0, duration: reduceMotion ? 0 : 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [direction, reduceMotion, seg]);

  useEffect(() => {
    const to = phase === "pouring" ? (slow ? 0.88 : 1) : phase === "done" ? 1 : 0;
    const duration = reduceMotion ? 0 : phase === "pouring" ? (slow ? 2400 : 750) : phase === "done" ? 200 : 380;
    Animated.timing(pour, { toValue: to, duration, easing: Easing.bezier(0.65, 0, 0.35, 1), useNativeDriver: false }).start();
  }, [phase, slow, reduceMotion, pour]);

  useEffect(() => {
    if (phase !== "done") return;
    const id = setTimeout(() => setPhase("idle"), DONE_MS);
    return () => clearTimeout(id);
  }, [phase]);

  async function submit() {
    if (sending.current || (!pending && !valid)) return;
    sending.current = true;
    setPhase("pouring");
    setSlow(false);
    setMessage("");
    const slowTimer = setTimeout(() => setSlow(true), SLOW_MS);
    const request = pending ?? { direction, amount, key: newAppTokenKey() };
    setPending(request);
    const send = () => moveAppTokenStake(request);
    try {
      // One quiet retry with the same key: the server applies a key once.
      const result = await send().catch(async (error: { status?: number; code?: string }) => {
        const rejected = [400, 402, 403].includes(error?.status ?? 0) || error?.code === "KEY_REUSED";
        if (rejected) throw error;
        await new Promise(resolve => setTimeout(resolve, 1200));
        return send();
      });
      setPending.complete(request, null);
      setAmount("");
      queryClient.setQueryData<AppTokensAccount>([APP_TOKENS_QUERY_KEY, address], current =>
        current ? { ...current, balance: result.balance, staked: result.staked } : current,
      );
      setDoneLabel(request.direction === "stake"
        ? t("appTokens.kindStaked", "Staked")
        : t("appTokens.kindUnstaked", "Unstaked"));
      setPhase("done");
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY, address] });
      void queryClient.invalidateQueries({ queryKey: [APP_TOKEN_STAKING_STATS_KEY] });
      refreshFanBadge();
    } catch (error) {
      const failure = error as { status?: number; message?: string; code?: string };
      const rejected = [400, 402, 403].includes(failure.status ?? 0) || failure.code === "KEY_REUSED";
      if (rejected) setPending.complete(request, null);
      setMessage(rejected && failure.message
        ? failure.message
        : t("staking.unconfirmed", "Couldn't confirm with Riftn. Try again. It won't stake twice."));
      setPhase(rejected ? "idle" : "failed");
      void refetch();
    } finally {
      clearTimeout(slowTimer);
      setSlow(false);
      sending.current = false;
    }
  }

  if (isPending && !pending) return <PageContentSkeleton section shape="figures" style={{ paddingHorizontal: 0 }} />;
  if (isError && !data && !pending) {
    return <KitButton label={t("staking.retryBalance", "Retry loading balances")} onPress={() => void refetch()} />;
  }

  const busy = phase === "pouring";
  const ready = (!!pending && phase === "failed") || (valid && phase === "idle");
  const solid = ready || phase === "done" || busy;
  const label = phase === "done" ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Ionicons name="checkmark" size={20} color="#FFFFFF" />
      <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "700" }}>{doneLabel}</Text>
    </View>
  ) : (
    <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "700", opacity: busy && !slow ? 0 : 1 }}>
      {busy
        ? (direction === "stake" ? t("staking.stakingNow", "Staking…") : t("staking.unstakingNow", "Unstaking…"))
        : pending ? t("staking.tryAgain", "Try again") : action}
    </Text>
  );

  return (
    <View style={{ gap: 20 }}>
      {!unstakeOnly && <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(255,255,255,0.65)" }}>
        {t("staking.inAppDescription", "Stake from your Riftn wallet. Unstake at any time to make your tokens available again.")}
      </Text>}

      <View style={{ flexDirection: "row" }}>
        <View style={{ flex: 1, paddingRight: 16 }}>
          <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.55)" }}>{t("staking.availableTokens", "Available tokens")}</Text>
          {data ? <RollingNumber value={balance} still={reduceMotion} style={{ marginTop: 6 }} /> : <Text style={{ marginTop: 6, color: "#FFFFFF", fontSize: 24 }}>—</Text>}
        </View>
        <View style={{ width: 1, backgroundColor: c.hairline }} />
        <View style={{ flex: 1, paddingLeft: 16 }}>
          <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.55)" }}>{t("staking.stakedTokens", "Staked tokens")}</Text>
          {data ? <RollingNumber value={staked} still={reduceMotion} style={{ marginTop: 6 }} /> : <Text style={{ marginTop: 6, color: "#FFFFFF", fontSize: 24 }}>—</Text>}
        </View>
      </View>

      {!unstakeOnly && <View accessibilityRole="radiogroup" onLayout={e => setSegWidth(e.nativeEvent.layout.width)}
        style={{ height: 44, borderRadius: 12, borderWidth: 1, borderColor: c.hairline, backgroundColor: "rgba(255,255,255,0.05)", padding: 4, flexDirection: "row" }}>
        <Animated.View pointerEvents="none" style={{
          position: "absolute", top: 4, bottom: 4, left: 4, width: Math.max(0, segWidth / 2 - 4), borderRadius: 9,
          backgroundColor: "rgba(255,255,255,0.2)",
          transform: [{ translateX: seg.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, segWidth / 2 - 4)] }) }],
        }} />
        {(["stake", "unstake"] as const).map(option => (
          <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: direction === option, disabled: !!pending || busy }}
            disabled={!!pending || busy} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
            onPress={() => { setDirection(option); setAmount(""); setMessage(""); if (phase === "done") setPhase("idle"); }}>
            <Text style={{ color: "#FFFFFF", opacity: direction === option ? 1 : 0.6, fontSize: 14, fontWeight: "600" }}>
              {option === "stake" ? stakeLabel : unstakeLabel}
            </Text>
          </Pressable>
        ))}
      </View>}

      <View style={{ gap: 12 }}>
        <View style={{ height: 52, borderRadius: 12, borderWidth: 1, borderColor: c.hairline, backgroundColor: "rgba(255,255,255,0.05)", flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 6 }}>
          <TextInput style={[FIELD_TEXT, { flex: 1, color: "#FFFFFF", fontSize: 16, paddingVertical: 0 }]}
            keyboardType="decimal-pad" value={amount} editable={!pending && !busy} maxLength={24}
            accessibilityLabel={t("appTokens.amount")} placeholder={t("appTokens.amount")} placeholderTextColor="rgba(255,255,255,0.4)"
            onChangeText={value => { setAmount(value.replace(",", ".")); if (phase === "done") setPhase("idle"); }} />
          <Pressable accessibilityRole="button" disabled={!!pending || busy || !data} onPress={() => setAmount(max)}
            style={({ pressed }) => ({ opacity: !!pending || busy || !data ? 0.5 : pressed ? 0.8 : 1 })}>
            <View style={{ height: 38, paddingHorizontal: 14, borderRadius: 9, borderWidth: 1, borderColor: c.hairline, backgroundColor: "rgba(255,255,255,0.07)", justifyContent: "center" }}>
              <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "600" }}>{t("staking.max")}</Text>
            </View>
          </Pressable>
        </View>
        {over ? <Text style={{ paddingHorizontal: 4, fontSize: 12, color: "rgba(255,255,255,0.6)" }}>{t("staking.overBalance", "That is more than you have.")}</Text> : null}

        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready, busy }} disabled={!ready} onPress={() => void submit()}
          onLayout={e => setButtonWidth(e.nativeEvent.layout.width)}
          style={({ pressed }) => ({ opacity: solid ? 1 : 0.5, transform: [{ scale: pressed && !reduceMotion ? 0.98 : 1 }] })}>
          {/* The pour: the theme colour fills the button from the left while the stake is on its way. */}
          <View style={{ height: 52, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" }}>
            <Animated.View pointerEvents="none" style={{
              position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: accent,
              width: pour.interpolate({ inputRange: [0, 1], outputRange: [0, buttonWidth || 1] }),
            }} />
            {label}
          </View>
        </Pressable>
      </View>

      {data?.held && !message ? <Text style={{ marginTop: -4, paddingHorizontal: 4, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.75)" }}>{t("banned.held")}</Text> : null}
      {message ? <Text accessibilityLiveRegion="polite" style={{ marginTop: -4, paddingHorizontal: 4, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.75)" }}>{message}</Text> : null}
    </View>
  );
}
