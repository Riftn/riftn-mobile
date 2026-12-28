import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { KitButton } from "../page/PageKit";
import { DIGITAL_PURCHASES_ENABLED, iosWebPurchaseLinkAllowed } from "../../config/storefront";
import { WEBSITE_LINK } from "../../config/links";
import { openInApp } from "../../libs/links.utils";
import { feeTokens, paidUntilText, type AgentFeeOverview, type AgentFeeState } from "../../libs/agentFees";

/**
 * One line under each agent: running until a date, or paused with a Start
 * button. The App Store build sells nothing (3.1.1): it shows the state, and
 * on the US storefront only, a link to pay on the website.
 */
export default function AgentFeeRow({
  agent,
  overview,
  onOpen,
}: {
  agent: AgentFeeState;
  overview: AgentFeeOverview;
  onOpen: () => void;
}) {
  const { t, i18n } = useTranslation();
  const running = agent.active;
  const language = i18n.language;
  const paidUntil = running && agent.paidUntil ? agent.paidUntil : null;
  // Date formatting is slow on Hermes; one row per agent redid it on every
  // render of the agents screen.
  const paidDate = useMemo(() => (paidUntil ? paidUntilText(paidUntil, language) : ""), [paidUntil, language]);
  const label = running && agent.paidUntil
    ? t("agents.fee.running", { defaultValue: "Running · paid until {{date}}", date: paidDate })
    : agent.renewError
      ? t("agents.fee.renewFailed", { defaultValue: "Paused · renewal needs more tokens" })
      : t("agents.fee.paused", { defaultValue: "Paused · {{amount}} tokens a month", amount: feeTokens(overview.price.tokens) });
  const action = DIGITAL_PURCHASES_ENABLED
    ? { label: running ? t("agents.fee.renew", { defaultValue: "Renew" }) : t("agents.fee.start", { defaultValue: "Start" }), onPress: onOpen }
    : iosWebPurchaseLinkAllowed() && !running
      ? { label: t("agents.fee.start", { defaultValue: "Start" }), onPress: () => openInApp(`${WEBSITE_LINK}/app/agents`) }
      : null;
  return (
    <View style={s.row}>
      <View style={s.left}>
        <View style={[s.dot, { backgroundColor: running ? "#34D399" : "#FBBF24" }]} />
        <Text style={s.text} numberOfLines={1}>{label}</Text>
      </View>
      {action ? <KitButton label={action.label} onPress={action.onPress} variant={running ? "quiet" : "primary"} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
    paddingVertical: 8, marginBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.12)",
  },
  left: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flexShrink: 1, color: "rgba(255,255,255,0.85)", fontSize: 13 },
});
