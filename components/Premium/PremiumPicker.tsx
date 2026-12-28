import React, { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Check, Minus, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { PRIVACY_POLICY_LINK, TERMS_OF_SERVICE_LINK } from "../../config/links";
import { TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { useAuthActions } from "../../context/AuthContext";
import { usePremium } from "../../hooks/usePremium";
import { useTokenCheckout } from "../../hooks/useTokenCheckout";
import { openInApp } from "../../libs/links.utils";
import { isSmallerPlan, PREMIUM_PLANS, PREMIUM_RANK } from "../../libs/premium-plans";
import { toastSuccess } from "../../libs/toast";
import { subscribePremium, type PremiumPlanId } from "../../services/premium.service";
import { useKitColors } from "../page/PageKit";
import GlassModal from "../ui/GlassModal";
import { useTokenTopUp } from "../Wallet/useTokenTopUp";

const muted = "rgba(255,255,255,0.74)";
const line = "rgba(255,255,255,0.13)";
const LABEL = 1.25;
const COLUMNS = LABEL + PREMIUM_RANK.length;
/** Widths, not flex: padding would pull the columns out of line with each other. */
const labelWidth = `${(LABEL / COLUMNS) * 100}%` as const;
const planWidth = `${100 / COLUMNS}%` as const;
const tokenCoin = require("../../assets/web-icons/dehub-coin.png");
type TopUp = ReturnType<typeof useTokenTopUp>;

/**
 * The three plans side by side. Tap one to compare it, then get it from the
 * Token balance. Where Tokens can't be spent it only compares what each has.
 */
export function PremiumPicker({ topUp, onDone }: { topUp: TopUp; onDone?: () => void }) {
  const { t, i18n } = useTranslation();
  const colors = useKitColors();
  const { requireAuth } = useAuthActions();
  const { me, onSale, change } = usePremium();
  const [picked, setPicked] = useState<PremiumPlanId | null>(null);
  const paid = me?.paid;
  const plan = picked ?? paid?.plan ?? "extra";
  const facts = PREMIUM_PLANS[plan];
  const current = paid?.plan === plan && !paid.nextPlan;
  const later = !current && paid?.status === "active" && isSmallerPlan(plan, paid.plan);
  const cost = later ? 0 : Number(me?.prices[plan] ?? facts.tokens);
  const { balance, short } = useTokenCheckout(cost, TOKEN_SPENDING_ENABLED && !!me);
  const upgrade = !later && !current && cost < facts.tokens;
  // Their badge already covers this plan or a bigger one, so say what paying adds.
  const covered = me?.source === "staking" && !!me.plan && !isSmallerPlan(me.plan, plan) ? me.plan : null;
  const busy = change.isPending;
  const number = (value: number) => value.toLocaleString(i18n.language);
  const shortName = (id: PremiumPlanId) => PREMIUM_PLANS[id].name.replace("Riftn ", "");

  const rank = PREMIUM_RANK.indexOf(plan);
  const spot = useSharedValue(rank);
  useEffect(() => { spot.value = withTiming(rank, { duration: 220 }); }, [rank, spot]);
  const highlight = useAnimatedStyle(() => ({ width: `${((LABEL + spot.value) / COLUMNS) * 100}%` }));

  const cell = (value: string | number) => <Text maxFontSizeMultiplier={1.2} style={{ color: "#fff", fontSize: 13, fontWeight: "600", textAlign: "center", fontVariant: ["tabular-nums"] }}>{value}</Text>;
  const yes = <Check size={18} color="#fff" strokeWidth={2.6} />;
  const perks: { label: string; of: (id: PremiumPlanId) => ReactNode }[] = [
    { label: t("premiumPlan.rowNoAds", { defaultValue: "No promoted posts" }), of: () => yes },
    { label: t("premium.markLabel", { defaultValue: "Blue tick" }), of: () => yes },
    { label: t("premiumPlan.rowAi", { defaultValue: "AI Tokens a month" }), of: id => cell(number(PREMIUM_PLANS[id].aiTokens)) },
    { label: t("premiumPlan.rowPeople", { defaultValue: "People you can add" }), of: id => PREMIUM_PLANS[id].seats ? cell(PREMIUM_PLANS[id].seats) : <Minus size={16} color="#fff" /> },
    { label: t("premiumPlan.visitors", { defaultValue: "Profile visitors" }), of: id => cell(t("premiumPlan.rowDays", { defaultValue: "{{amount}} days", amount: PREMIUM_PLANS[id].visitorDays })) },
    { label: t("premiumPlan.rowBoosts", { defaultValue: "Boosts every 2 weeks" }), of: id => cell(PREMIUM_PLANS[id].boosts) },
  ];

  const note = later && paid
    ? t("premiumPlan.startsLater", { date: new Date(paid.paidUntil).toLocaleDateString(i18n.language) })
    : upgrade
      ? t("premiumPlan.upgradeNote")
      : [
          covered && !current ? t("premiumPlan.alreadyFree", { plan: PREMIUM_PLANS[covered].name, amount: number(facts.aiTokens) }) : "",
          t("premiumPlan.renews", { defaultValue: "Renews every 30 days at {{amount}} Tokens. Cancel any time.", amount: number(facts.tokens) }),
        ].filter(Boolean).join(" ");

  const confirm = () => requireAuth(() => {
    if (!me) return;
    if (short) return topUp.open();
    change.mutate(() => subscribePremium(plan), {
      onSuccess: () => {
        toastSuccess(later ? t("premiumPlan.changeSaved") : t("premiumPlan.welcome", { plan: facts.name }));
        onDone?.();
      },
    });
  });
  const off = !onSale || current || busy;
  const label = current ? t("premiumPlan.current")
    : !onSale ? t("premiumPlan.soon")
      : short ? t("tokenPacks.title", { defaultValue: "Buy tokens" })
        : later ? t("premiumPlan.switch")
          : t("premiumPlan.get", { defaultValue: "Get {{plan}} for {{amount}} Tokens", plan: shortName(plan), amount: number(cost) });
  const known = balance !== null && !current && !later;

  return (
    <View testID="premium-picker">
      <View>
        {/* What is before the highlight grows and shrinks, so it slides the right way in both reading directions. */}
        <View pointerEvents="none" className="flex-row" style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}>
          <Animated.View style={highlight} />
          <View style={{ width: planWidth, borderRadius: colors.isMinimal ? 0 : 10, backgroundColor: line }} />
        </View>
        <View className="flex-row">
          <View style={{ width: labelWidth }} />
          {PREMIUM_RANK.map(id => (
            <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: id === plan }} disabled={busy} onPress={() => setPicked(id)}
              style={{ width: planWidth, alignItems: "center", paddingTop: 12, paddingBottom: 10, paddingHorizontal: 2 }}>
              <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>{shortName(id)}</Text>
              {TOKEN_SPENDING_ENABLED && <>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={{ color: "#fff", fontSize: 20, lineHeight: 26, marginVertical: 2, letterSpacing: -0.4, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{number(PREMIUM_PLANS[id].tokens)}</Text>
                <Text maxFontSizeMultiplier={1.1} style={{ color: muted, fontSize: 13, lineHeight: 16, textAlign: "center" }}>{t("premiumPlan.aMonth", { defaultValue: "Tokens a month" })}</Text>
              </>}
            </Pressable>
          ))}
        </View>
        {perks.map(perk => (
          <View key={perk.label} className="flex-row" style={{ minHeight: 48, borderTopWidth: 1, borderColor: line }}>
            <View style={{ width: labelWidth, justifyContent: "center", paddingVertical: 6, paddingEnd: 8 }}>
              <Text maxFontSizeMultiplier={1.2} style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>{perk.label}</Text>
            </View>
            {PREMIUM_RANK.map(id => (
              <Pressable key={id} accessible={false} disabled={busy} onPress={() => setPicked(id)} style={{ width: planWidth, alignItems: "center", justifyContent: "center" }}>{perk.of(id)}</Pressable>
            ))}
          </View>
        ))}
      </View>

      {TOKEN_SPENDING_ENABLED && <>
        <View className="flex-row items-center justify-between" style={{ minHeight: 44, marginTop: 6, gap: 12, opacity: known ? 1 : 0 }}>
          <Text style={{ color: muted, fontSize: 14 }}>{short
            ? t("tokenPacks.have", { defaultValue: "You have {{amount}}", amount: number(balance ?? 0) })
            : t("premiumPlan.left", { defaultValue: "Left from your {{amount}}", amount: number(balance ?? 0) })}</Text>
          <View className="flex-row items-center" style={{ gap: 5 }}>
            <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{short
              ? t("topUp.short", { defaultValue: "{{amount}} Tokens short", amount: number(Math.ceil(cost - (balance ?? 0))) })
              : number(Math.floor((balance ?? 0) - cost))}</Text>
            {!short && <Image source={tokenCoin} accessibilityIgnoresInvertColors style={{ width: 16, height: 16 }} />}
          </View>
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: off, busy }} disabled={off} onPress={confirm}
          style={({ pressed }) => ({ opacity: off ? 0.55 : pressed ? 0.85 : 1 })}>
          <View style={{ minHeight: 46, borderRadius: colors.isMinimal ? 0 : 10, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.activeBg }}>
            {busy ? <ActivityIndicator color={colors.activeInk} />
              : <Text style={{ color: colors.activeInk, fontSize: 15, fontWeight: "700", textAlign: "center" }}>{label}</Text>}
          </View>
        </Pressable>
        <Text style={{ color: muted, fontSize: 13, lineHeight: 18, marginTop: 10, textAlign: "center" }}>{note}</Text>
        <View className="flex-row justify-center" style={{ gap: 24 }}>
          {([[t("premiumPlan.terms", { defaultValue: "Terms" }), TERMS_OF_SERVICE_LINK], [t("premiumPlan.privacy", { defaultValue: "Privacy" }), PRIVACY_POLICY_LINK]] as const).map(([name, url]) => (
            <Pressable key={url} accessibilityRole="link" onPress={() => { void openInApp(url); }} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontSize: 13 }}>{name}</Text>
            </Pressable>
          ))}
        </View>
      </>}
    </View>
  );
}

/** The same picker as a sheet, for anywhere Premium comes up. */
export function PremiumSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const topUp = useTokenTopUp(onClose);
  return (
    <>
      <GlassModal visible={open && !topUp.showing} onClose={onClose} presentation="bottom" maxHeight="92%" scrollable>
        <View onStartShouldSetResponder={() => true} style={{ padding: 20, paddingBottom: 8 }}>
          <View className="flex-row items-center justify-between" style={{ height: 28, marginBottom: 12 }}>
            <Text accessibilityRole="header" style={{ color: "#fff", fontSize: 20, fontWeight: "700" }}>{t("premiumPlan.pick", { defaultValue: "Pick your Premium" })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })} onPress={onClose}
              style={{ width: 44, height: 44, marginEnd: -12, alignItems: "center", justifyContent: "center" }}>
              <X size={20} color="#fff" />
            </Pressable>
          </View>
          <PremiumPicker topUp={topUp} onDone={onClose} />
        </View>
      </GlassModal>
      {topUp.sheet}
    </>
  );
}
