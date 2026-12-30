import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import ConfirmModal from "../common/ConfirmModal";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { SettingInfoButton } from "../Settings/SettingsPrimitives";
import { KitButton, PageSection } from "../page/PageKit";
import { TokenLimit } from "./ConnectionControls";
import PlugLine, { onComputer } from "./PlugLine";
import { PlugMark } from "./PlugMark";
import { useAuthState, useUser } from "../../context/AuthContext";
import { toastError, toastSuccess } from "../../libs";
import { CONNECT_APPS, CONNECT_SWITCHES, connectRows, isOn, switched, type ConnectRow, type ConnectSwitch } from "../../libs/connect-apps";
import { formatCount } from "../../libs/format-count";
import { openExternalLink } from "../../libs/links.utils";
import { TOKEN_LIMIT, endConnection, getConnections, paysWithTokens, setConnectionLimit, setConnectionPermissions, type Connection } from "../../services/connector.service";
import { errorLine } from '../../libs/friendly-error';

const PAGE = "https://riftn.com/connect";
const LABEL: Record<ConnectSwitch["id"], string> = {
  account: "plugIn.account",
  post: "plugIn.post",
  community: "accountConnect.canCommunity",
  create: "accountConnect.canGenerate",
  messages: "accountConnect.canMessages",
  agents: "accountConnect.canAgents",
  gpu: "accountConnect.canGpu",
  pay: "accountConnect.canSpend",
};

/** Riftn, the apps on one line under it, and the switches of the chosen one. The app half of web's PlugIn. */
export default function PlugIn() {
  const { t } = useTranslation();
  const { isSignedIn } = useAuthState();
  const wallet = useUser()?.walletAddress;
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [leaving, setLeaving] = useState<ConnectRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Changes go out one after the other, each with the full list, so quick taps end where the person left them.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const current = useRef(wallet);
  current.current = wallet;

  const explain = useCallback((e: unknown) => setError(errorLine(e, t("accountConnect.failed"))), [t]);
  const load = useCallback(async () => {
    if (!isSignedIn) return;
    try {
      const linked = await getConnections(wallet);
      if (current.current === wallet && !waiting.current) { setConnections(linked); setError(""); }
    } catch (e) { if (current.current === wallet) explain(e); }
  }, [explain, isSignedIn, wallet]);
  // Another profile has its own apps. Connecting happens in the other app, so look again on every return.
  useEffect(() => {
    setConnections(null);
    setError("");
    setLeaving(null);
    void load();
    const back = AppState.addEventListener("change", (state) => { if (state === "active") void load(); });
    return () => back.remove();
  }, [load]);

  const rows = connectRows(connections ?? []);
  const row = rows.find((item) => item.key === chosen) ?? rows.find((item) => item.connection) ?? rows[0];
  const { connection } = row;
  const held = connection?.scopes ?? [];
  const chatgpt = row.app === "chatgpt";
  const pays = paysWithTokens(held);
  const limit = connection?.daily_tokens ?? TOKEN_LIMIT;

  const patch = (id: string, values: Partial<Connection>) => setConnections((items) => items?.map((item) => (item.id === id ? { ...item, ...values } : item)) ?? null);
  function send(change: () => Promise<unknown>) {
    setError("");
    waiting.current += 1;
    queue.current = queue.current.then(change).then(() => { waiting.current -= 1; }, async (e) => {
      waiting.current -= 1;
      // Shows what is really allowed again.
      await load();
      if (current.current === wallet) explain(e);
    });
  }
  async function disconnect() {
    const gone = leaving?.connection;
    if (!gone) return;
    setBusy(true);
    setError("");
    try {
      await endConnection(wallet, gone.id);
      setConnections((items) => items?.filter((item) => item.id !== gone.id) ?? null);
    } catch (e) { explain(e); } finally { setBusy(false); setLeaving(null); }
  }
  function flip(item: ConnectSwitch, on: boolean) {
    if (!connection) return;
    const scopes = switched(item, held, on);
    // An app that may do nothing is a disconnected one.
    if (!scopes.length) { setLeaving(row); return; }
    patch(connection.id, { scopes, ...(item.id === "pay" && on ? { daily_tokens: limit } : {}) });
    send(() => setConnectionPermissions(wallet, connection.id, scopes));
  }
  function connect() {
    const app = CONNECT_APPS.find((item) => item.id === row.app);
    if (app && "url" in app) void openExternalLink(app.url);
  }
  async function copyLink() {
    try { await Clipboard.setStringAsync(PAGE); toastSuccess(t("plugIn.copied")); } catch { toastError(t("toasts.failed_to_copy")); }
  }

  return (
    <>
      <PageSection>
        <PlugLine rows={rows} chosen={row} onChoose={setChosen} loading={isSignedIn && !connections && !error} />
      </PageSection>
      <PageSection>
        <View style={styles.head}>
          <PlugMark of={row.app} size={24} />
          <Text accessibilityRole="header" style={styles.title}>{t("plugIn.may", { app: row.name })}</Text>
        </View>
        {CONNECT_SWITCHES.map((item, index) => {
          const never = chatgpt && (item.id === "pay" || item.id === "gpu");
          const note = never ? t("plugIn.notInChatgpt") : item.id === "pay" && pays && limit > 0 ? t("plugIn.spentOf", { spent: formatCount(connection?.spent_today ?? 0), limit: formatCount(limit) }) : "";
          return (
            <SwitchLine key={item.id} style={[styles.row, index > 0 && styles.line]}>
              <View style={styles.fill}>
                <Text style={styles.label}>{t(LABEL[item.id])}</Text>
                {!!note && <Text style={styles.small}>{note}</Text>}
              </View>
              <CustomSwitch value={!never && isOn(item, held)} disabled={!connection || never || busy} accessibilityLabel={t(LABEL[item.id])} onValueChange={(on) => flip(item, on)} />
            </SwitchLine>
          );
        })}
        {connection && pays && !chatgpt && (
          <View style={[styles.line, styles.limit]}>
            <View style={styles.limitHead}>
              <Text style={styles.label}>{t("accountConnect.limitTitle")}</Text>
              <SettingInfoButton label={t("accountConnect.limitTitle")} info={t("accountConnect.limitBody")} />
            </View>
            <TokenLimit value={limit} disabled={busy} onChange={(daily_tokens) => { patch(connection.id, { daily_tokens }); send(() => setConnectionLimit(wallet, connection.id, daily_tokens)); }} />
          </View>
        )}
        <View style={styles.action}>
          {connection
            ? <KitButton variant="quiet" disabled={busy} label={t("plugIn.disconnectApp", { app: row.name })} onPress={() => setLeaving(row)} />
            : onComputer(row)
              ? <KitButton label={t("plugIn.copyLink")} onPress={copyLink} />
              : <KitButton label={t("plugIn.connectApp", { app: row.name })} onPress={connect} />}
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </PageSection>
      <ConfirmModal visible={!!leaving} title={t("plugIn.disconnectAsk", { app: leaving?.name ?? "" })} confirmKind="danger" confirmText={t("accountConnect.disconnect")} loading={busy} onConfirm={disconnect} onCancel={() => setLeaving(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 },
  title: { flex: 1, color: "#FFFFFF", fontSize: 17, lineHeight: 22, fontWeight: "600" },
  row: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  fill: { flex: 1, minWidth: 0 },
  label: { color: "#FFFFFF", fontSize: 15, lineHeight: 20, fontWeight: "500" },
  small: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  limit: { paddingTop: 10, gap: 8 },
  limitHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  action: { marginTop: 14 },
  error: { color: "#FCA5A5", fontSize: 14, lineHeight: 20, marginTop: 10 },
});
