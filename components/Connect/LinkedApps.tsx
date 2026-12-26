import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { KitButton, PageSection } from "../page/PageKit";
import { PageRow } from "../page/PageRow";
import { TokenLimit } from "./ConnectionControls";
import { useAuthActions, useAuthState, useUser } from "../../context/AuthContext";
import { formatCount } from "../../libs/format-count";
import { openExternalLink } from "../../libs/links.utils";
import {
  endConnection,
  getConnections,
  getConnectorActivity,
  namedPermissions,
  setConnectionLimit,
  type Connection,
  type ConnectorActivity,
} from "../../services/connector.service";

const ACTIVITY_SHOWN = 20;

/** The apps that can use this account: what each may do, its daily limit, what they did, and how to end them. */
export default function LinkedApps() {
  const { t, i18n } = useTranslation();
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const wallet = useUser()?.walletAddress;
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [activity, setActivity] = useState<ConnectorActivity[]>([]);
  const [showActivity, setShowActivity] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Another profile has its own apps.
  useEffect(() => { setConnections(null); setActivity([]); setError(""); }, [wallet]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : t("accountConnect.failed")); } finally { setBusy(false); }
  }
  const load = () => run(async () => {
    const [linked, done] = await Promise.all([getConnections(wallet), getConnectorActivity(wallet)]);
    setConnections(linked);
    setActivity(done);
  });
  const disconnect = (id: string) => run(async () => {
    await endConnection(wallet, id);
    setConnections((items) => items?.filter((item) => item.id !== id) ?? null);
  });
  const setLimit = (id: string, daily_tokens: number) => run(async () => {
    await setConnectionLimit(wallet, id, daily_tokens);
    setConnections((items) => items?.map((item) => (item.id === id ? { ...item, daily_tokens } : item)) ?? null);
  });

  const locale = i18n.language.replace("_", "-");
  const day = (ms: number) => new Date(ms).toLocaleDateString(locale, { month: "short", day: "numeric" });
  const when = (ms: number) => new Date(ms).toLocaleString(locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const may = (scopes: string[]) => namedPermissions(scopes).map(({ title }) => t(title)).join(" · ");
  const apps = connections?.filter((item) => item.kind !== "key");

  return (
    <PageSection title={t("connect.linkedApps")}>
      {!apps ? (
        <PageRow
          disabled={busy}
          open={isSignedIn ? false : undefined}
          label={isSignedIn ? t("accountConnect.showApps") : t("accountConnect.signIn")}
          onPress={isSignedIn ? load : () => requireAuth(() => {})}
        />
      ) : (
        <>
          {!apps.length && <Text style={[styles.body, styles.gap]}>{t("accountConnect.empty")}</Text>}
          {apps.map((app) => (
            <View key={app.id} style={styles.app}>
              <View style={styles.head}>
                <View style={styles.fill}>
                  <Text style={styles.name}>{app.client_name}</Text>
                  <Text style={styles.small}>{[app.host, app.used_at && t("accountConnect.lastUsed", { when: day(app.used_at) })].filter(Boolean).join(" · ")}</Text>
                </View>
                <KitButton variant="quiet" disabled={busy} label={t("accountConnect.disconnect")} onPress={() => disconnect(app.id)} />
              </View>
              {may(app.scopes) ? <Text style={[styles.small, styles.under]}>{may(app.scopes)}</Text> : null}
              {app.daily_tokens !== undefined && (
                <View style={styles.gap}>
                  <TokenLimit value={app.daily_tokens} disabled={busy} onChange={(tokens) => setLimit(app.id, tokens)} />
                  {app.spent_today ? <Text style={[styles.small, styles.under]}>{t("accountConnect.spentToday", { tokens: formatCount(app.spent_today) })}</Text> : null}
                </View>
              )}
            </View>
          ))}
          {activity.length > 0 && (
            <>
              <PageRow label={t("accountConnect.whatTheyDid")} open={showActivity} onPress={() => setShowActivity((shown) => !shown)} />
              {showActivity && activity.slice(0, ACTIVITY_SHOWN).map((row, index) => (
                <View key={`${row.at}-${index}`} style={styles.did}>
                  <Text
                    style={[styles.what, row.url?.startsWith("https://riftn.com/") && styles.link]}
                    onPress={row.url?.startsWith("https://riftn.com/") ? () => openExternalLink(row.url!) : undefined}
                  >
                    {row.title}{row.ok ? "" : ` · ${t("accountConnect.didNotWork")}`}
                  </Text>
                  <Text style={styles.small}>{[row.app, row.as && `@${row.as}`, when(row.at)].filter(Boolean).join(" · ")}</Text>
                </View>
              ))}
            </>
          )}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={[styles.error, styles.gap]}>{error}</Text> : null}
    </PageSection>
  );
}

const styles = StyleSheet.create({
  body: { color: "#D4D4D8", fontSize: 14, lineHeight: 20, paddingBottom: 8 },
  gap: { marginTop: 10 },
  under: { marginTop: 6 },
  app: { marginTop: 12, marginBottom: 4, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  fill: { flex: 1, minWidth: 0 },
  name: { color: "#FFFFFF", fontSize: 15, lineHeight: 20, fontWeight: "600" },
  small: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  did: { paddingVertical: 8 },
  what: { color: "#FFFFFF", fontSize: 14, lineHeight: 20 },
  link: { textDecorationLine: "underline" },
  error: { color: "#FCA5A5", fontSize: 14, lineHeight: 20 },
});
