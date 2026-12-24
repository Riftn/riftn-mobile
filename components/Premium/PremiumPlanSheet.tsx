import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { usePremium } from "../../hooks/usePremium";
import { useTokenCheckout } from "../../hooks/useTokenCheckout";
import { isSmallerPlan, PREMIUM_PLANS } from "../../libs/premium-plans";
import { toastSuccess } from "../../libs/toast";
import { subscribePremium, type PremiumPlanId } from "../../services/premium.service";
import { KitButton } from "../page/PageKit";
import { TokenPayRows } from "../Subscription/TokenPayRows";
import GlassModal from "../ui/GlassModal";
import { useTokenTopUp } from "../Wallet/useTokenTopUp";

/** Buy a plan from the Token balance, or move to another one. */
export function PremiumPlanSheet({ plan, onClose }: { plan: PremiumPlanId | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { me, change } = usePremium();
  const topUp = useTokenTopUp(onClose);
  const paid = me?.paid;
  const later = !!plan && paid?.status === "active" && isSmallerPlan(plan, paid.plan);
  const cost = !plan || later ? 0 : Number(me?.prices[plan] ?? PREMIUM_PLANS[plan].tokens);
  const { balance, short } = useTokenCheckout(cost, !!plan);
  const name = plan ? PREMIUM_PLANS[plan].name : "";
  const upgrade = !!plan && !later && cost < PREMIUM_PLANS[plan].tokens;
  const busy = change.isPending;
  // Their badge already covers this plan or a bigger one, so say what paying adds.
  const covered = !!plan && me?.source === "staking" && !!me.plan && !isSmallerPlan(me.plan, plan) ? me.plan : null;
  const renews = t("premiumPlan.renewNote");

  const confirm = () => {
    if (!plan) return;
    if (short) return topUp.open();
    change.mutate(() => subscribePremium(plan), {
      onSuccess: () => {
        toastSuccess(later ? t("premiumPlan.changeSaved") : t("premiumPlan.welcome", { plan: name }));
        onClose();
      },
    });
  };

  const note = short
    ? t("appTokens.errorInsufficient")
    : later && paid
      ? t("premiumPlan.startsLater", { date: new Date(paid.paidUntil).toLocaleDateString(i18n.language) })
      : upgrade ? t("premiumPlan.upgradeNote")
        : plan && covered
          ? `${t("premiumPlan.alreadyFree", { plan: PREMIUM_PLANS[covered].name, amount: PREMIUM_PLANS[plan].aiTokens.toLocaleString(i18n.language) })} ${renews}`
          : renews;

  return (
    <>
      <GlassModal visible={!!plan && !topUp.showing} onClose={() => { if (!busy) onClose(); }} presentation="bottom" dragFromContent dismissible={!busy}>
        <View style={s.body}>
          <Text style={s.title}>{name}</Text>
          <TokenPayRows cost={cost} balance={balance} note={note} />
          <KitButton
            onPress={confirm}
            disabled={busy || !me}
            label={short ? t("badgeShowcase.buyTokens") : later ? t("premiumPlan.switch") : t("premiumPlan.start", { plan: name })}
          />
        </View>
      </GlassModal>
      {topUp.sheet}
    </>
  );
}

const s = StyleSheet.create({
  body: { padding: 18, gap: 14 },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", textAlign: "center" },
});
