/**
 * ConnectApprovalScreen
 * =====================
 * One question with a yes and a no, for a link an assistant sent:
 *   ?authorization=<id>  may this app use my account, and for what
 *   ?payment=<id>        may this app make this payment with my Tokens
 * Native port of web's ApproveConnection and ApprovePayment.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { KitButton, PageSection } from "../components/page/PageKit";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import ScreenHeader from "../components/ScreenHeader";
import { SettingInfoButton } from "../components/Settings/SettingsPrimitives";
import { PermissionSwitches, SignedInAs, TokenLimit } from "../components/Connect/ConnectionControls";
import { useAuthActions, useAuthState, useUser } from "../context/AuthContext";
import type { AppStackParamList } from "../navigation/types";
import { ScreenNames } from "../navigation/ScreenNames";
import { errorLine } from '../libs/friendly-error';
import {
  TOKEN_LIMIT,
  answerConnection,
  connectorPayment,
  getConnectionRequest,
  paysWithTokens,
  type ConnectionRequest,
  type PaymentRequest,
} from "../services/connector.service";

interface Choice { label: string; onPress: () => void; disabled?: boolean; quiet?: boolean }

/** The question, with its answers held at the bottom of the screen. */
function OneTask({ title, children, choices, error }: { title?: string; children?: React.ReactNode; choices?: Choice[]; error?: string }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <ScreenHeader title={t("nav.connectAi")} />
      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageSection>
          {title ? <Text accessibilityRole="header" style={styles.title}>{title}</Text> : <PageContentSkeleton section count={5} style={styles.loading} />}
          {children}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </PageSection>
      </ScrollView>
      {choices?.length ? (
        <View style={[styles.choices, { paddingBottom: insets.bottom + 12 }]}>
          {choices.map(({ label, onPress, disabled, quiet }) => (
            <KitButton key={label} fit variant={quiet ? "quiet" : "primary"} label={label} disabled={disabled} onPress={onPress} style={styles.fill} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ApproveConnection({ id }: { id: string }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const wallet = useUser()?.walletAddress;
  const [request, setRequest] = useState<ConnectionRequest | null>(null);
  const [on, setOn] = useState<string[]>([]);
  const [limit, setLimit] = useState(TOKEN_LIMIT);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<"" | "yes" | "no">("");
  const [error, setError] = useState("");
  const [expired, setExpired] = useState("");

  useEffect(() => {
    let active = true;
    getConnectionRequest(id).then((asked) => {
      if (!active) return;
      setRequest(asked);
      setOn(asked.suggested ?? asked.scopes);
      setLimit(asked.token_limit ?? TOKEN_LIMIT);
    }).catch((e) => { if (active) setExpired(e.message); });
    return () => { active = false; };
  }, [id]);

  async function decide(approve: boolean) {
    if (!request) return;
    setBusy(true);
    setError("");
    try {
      const redirect = await answerConnection(request, wallet, { request_id: id, approve, scopes: on, daily_tokens: limit });
      setSent(approve ? "yes" : "no");
      await Linking.openURL(redirect);
    } catch (e) { setError(errorLine(e, t("accountConnect.failed"))); } finally { setBusy(false); }
  }

  if (expired) return (
    <OneTask title={t("accountConnect.expiredTitle")} choices={[{ label: t("accountConnect.startAgain"), onPress: () => navigation.replace(ScreenNames.Connect) }]}>
      <Text accessibilityRole="alert" style={styles.body}>{expired}</Text>
    </OneTask>
  );
  if (!request) return <OneTask />;

  const app = request.client_name;
  if (sent) return (
    <OneTask title={sent === "yes" ? t("accountConnect.connected") : t("accountConnect.notConnected")} error={error}>
      <Text style={styles.body}>{t("connect.goBackTo", { app })}</Text>
    </OneTask>
  );

  const host = request.client_host || request.callback_origin.replace(/^https:\/\//, "");
  return (
    <OneTask
      title={t("accountConnect.wantsAccess", { app })}
      error={error}
      choices={isSignedIn ? [
        { label: t("accountConnect.deny"), quiet: true, disabled: busy, onPress: () => decide(false) },
        { label: t("accountConnect.allow"), disabled: busy || !on.length, onPress: () => decide(true) },
      ] : [{ label: t("accountConnect.signIn"), onPress: () => requireAuth(() => {}) }]}
    >
      <Text style={request.trusted ? styles.body : styles.warning}>
        {request.on_device ? t("accountConnect.fromDevice") : request.trusted ? t("accountConnect.fromHost", { host }) : t("accountConnect.unknownHost", { host })}
      </Text>
      {isSignedIn && (
        <>
          <View style={styles.block}><SignedInAs /></View>
          <View style={styles.block}><PermissionSwitches offered={request.scopes} on={on} onChange={setOn} disabled={busy} /></View>
          {paysWithTokens(on) && (
            <>
              <View style={styles.heading}>
                <Text style={styles.name}>{t("accountConnect.limitTitle")}</Text>
                <SettingInfoButton label={t("accountConnect.limitTitle")} info={t("accountConnect.limitBody")} />
              </View>
              <TokenLimit value={limit} limits={request.token_limits} onChange={setLimit} disabled={busy} />
            </>
          )}
        </>
      )}
    </OneTask>
  );
}

function ApprovePayment({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const wallet = useUser()?.walletAddress;
  const [payment, setPayment] = useState<PaymentRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = useCallback(async (approve?: boolean) => {
    setBusy(true);
    setError("");
    try { setPayment(await connectorPayment(wallet, id, approve)); } catch (e) { setError(errorLine(e, t("accountConnect.failed"))); } finally { setBusy(false); }
  }, [id, t, wallet]);
  useEffect(() => { if (isSignedIn) void send(); }, [isSignedIn, send]);

  const question = t("accountConnect.payTitle");
  if (!isSignedIn) return <OneTask title={question} choices={[{ label: t("accountConnect.signIn"), onPress: () => requireAuth(() => {}) }]} />;
  if (!payment) return (
    <OneTask title={error ? question : undefined} error={error} choices={error ? [{ label: t("accountConnect.payCheck"), disabled: busy, onPress: () => send() }] : undefined} />
  );

  const locale = i18n.language.replace("_", "-"), app = payment.app;
  const title = {
    needs_approval: question,
    done: t("accountConnect.payDone"),
    failed: t("accountConnect.payFailed"),
    ready: t("accountConnect.payReady"),
    paying: t("accountConnect.payOnItsWay"),
    unknown: t("accountConnect.payOnItsWay"),
  }[payment.status];
  const facts = [
    { label: t("accountConnect.payFor"), value: payment.what },
    { label: t("accountConnect.payTo"), value: payment.to },
    {
      label: t("accountConnect.payPrice"),
      value: `${t("accountConnect.payTokens", { tokens: payment.tokens.toLocaleString(locale) })} · ${new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(payment.tokens / 1000)}`,
    },
  ];
  const choices: Choice[] = payment.status === "needs_approval" ? [
    { label: t("accountConnect.payNo"), quiet: true, disabled: busy, onPress: () => send(false) },
    { label: t("accountConnect.payYes"), disabled: busy, onPress: () => send(true) },
  ] : ["paying", "unknown"].includes(payment.status)
    ? [{ label: t("accountConnect.payCheck"), disabled: busy, onPress: () => send(true) }]
    : [{ label: t("connect.linkedApps"), quiet: true, onPress: () => navigation.replace(ScreenNames.Connect) }];

  return (
    <OneTask title={title} error={error} choices={choices}>
      <Text style={styles.body}>
        {payment.status === "needs_approval" ? t("accountConnect.payAsks", { app }) : payment.error || t("connect.goBackTo", { app })}
      </Text>
      <View style={styles.block}>
        {facts.map(({ label, value }) => (
          <View key={label} style={styles.fact}>
            <Text style={styles.small}>{label}</Text>
            <Text selectable style={styles.value}>{value}</Text>
          </View>
        ))}
      </View>
      {payment.status === "needs_approval" && <View style={styles.block}><SignedInAs /></View>}
    </OneTask>
  );
}

export default function ConnectApprovalScreen() {
  const { params } = useRoute<RouteProp<AppStackParamList, ScreenNames.ConnectApproval>>();
  // Keyed, so a second link never shows the answer to the first.
  return params?.payment
    ? <ApprovePayment key={params.payment} id={params.payment} />
    : <ApproveConnection key={params?.authorization} id={params?.authorization ?? ""} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  fill: { flex: 1 },
  scroll: { paddingBottom: 24 },
  title: { color: "#FFFFFF", fontSize: 21, lineHeight: 27, fontWeight: "600" },
  body: { color: "#D4D4D8", fontSize: 14, lineHeight: 20, marginTop: 8 },
  warning: { color: "#FFFFFF", fontSize: 14, lineHeight: 20, fontWeight: "600", marginTop: 8 },
  loading: { paddingHorizontal: 0 },
  heading: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 20, marginBottom: 8 },
  name: { color: "#FFFFFF", fontSize: 15, lineHeight: 20, fontWeight: "600" },
  small: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, marginBottom: 8 },
  block: { marginTop: 16 },
  fact: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  value: { color: "#FFFFFF", fontSize: 16, lineHeight: 22, fontWeight: "600", marginTop: -6, marginBottom: 12 },
  error: { color: "#FCA5A5", fontSize: 14, lineHeight: 20, marginTop: 14 },
  choices: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 10 },
});
