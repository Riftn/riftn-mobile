import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useUser } from "../../context/AuthContext";
import { openExternalLink } from "../../libs/links.utils";
import { getConnectorActivity, type ConnectorActivity } from "../../services/connector.service";
import { errorLine } from '../../libs/friendly-error';

const SHOWN = 20;

/** The last things connected apps did on this account. */
export default function WhatTheyDid() {
  const { t, i18n } = useTranslation();
  const wallet = useUser()?.walletAddress;
  const [activity, setActivity] = useState<ConnectorActivity[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    getConnectorActivity(wallet).then(
      (rows) => { if (active) setActivity(rows); },
      (e) => { if (active) setError(errorLine(e, t("accountConnect.failed"))); },
    );
    return () => { active = false; };
  }, [t, wallet]);
  const when = (ms: number) => new Date(ms).toLocaleString(i18n.language.replace("_", "-"), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  if (error) return <Text accessibilityRole="alert" style={styles.error}>{error}</Text>;
  if (!activity) return <View style={styles.wait} />;
  if (!activity.length) return <Text style={styles.small}>{t("plugIn.nothingYet")}</Text>;
  return (
    <View style={styles.list}>
      {activity.slice(0, SHOWN).map((row, index) => {
        const link = row.url?.startsWith("https://riftn.com/") ? row.url : undefined;
        return (
          <View key={`${row.at}-${index}`}>
            <Text style={[styles.what, link && styles.link]} onPress={link ? () => openExternalLink(link) : undefined}>
              {row.title}{row.ok ? "" : ` · ${t("accountConnect.didNotWork")}`}
            </Text>
            <Text style={styles.small}>{[row.app, row.as && `@${row.as}`, when(row.at)].filter(Boolean).join(" · ")}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  wait: { height: 40 },
  what: { color: "#FFFFFF", fontSize: 14, lineHeight: 20 },
  link: { textDecorationLine: "underline" },
  small: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  error: { color: "#FCA5A5", fontSize: 14, lineHeight: 20 },
});
