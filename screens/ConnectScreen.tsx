/**
 * ConnectScreen
 * =============
 * Native port of the web ConnectPage (/connect): the public MCP server URL
 * with a copy button, and the manual steps for adding it to ChatGPT and
 * Claude. The one-tap guides for each assistant live in ConnectGuideScreen.
 */
import React, { useCallback } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { KitButton, PageSection } from "../components/page/PageKit";
import { PageRow } from "../components/page/PageRow";
import ScreenHeader from "../components/ScreenHeader";
import { toastError, toastSuccess } from "../libs";
import { openExternalLink } from "../libs/links.utils";
import { ScreenNames } from "../navigation/ScreenNames";
import { ACCOUNT_CONNECTIONS_URL, AI_APPS, MCP_URL, PERSONAL_KEYS_URL } from "../config/connect-ai";

function Steps({ items }: { items: string[] }) {
  return (
    <View style={styles.steps}>
      {items.map((text, i) => (
        <View key={i} style={styles.stepRow}>
          <Text style={styles.stepNum}>{i + 1}.</Text>
          <Text style={styles.stepText}>{text}</Text>
        </View>
      ))}
    </View>
  );
}

export default function ConnectScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const chatgpt = AI_APPS.chatgpt;
  const claude = AI_APPS.claude;

  const copyUrl = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(MCP_URL);
      toastSuccess(t("connect.urlCopied"));
    } catch {
      toastError(t("toasts.failed_to_copy"));
    }
  }, [t]);

  return (
    <View style={styles.root}>
      <ScreenHeader title={t("nav.connectAi")} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <Text style={styles.title}>{t("connect.title")}</Text>
          <Text style={styles.subtitle}>{t("connect.subtitleAccount")}</Text>
        </View>

        <View style={styles.urlRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.urlLabel}>{t("connect.serverUrl")}</Text>
            <Text selectable style={styles.urlText}>{MCP_URL}</Text>
          </View>
          <KitButton label={t("common.copy")} onPress={copyUrl} />
        </View>

        <View style={styles.agents}>
          <Text style={styles.agentTitle}>{t("connect.agentsTitle")}</Text>
          <Text style={styles.agentBody}>{t("connect.agentsBody")}</Text>
          <PageRow label={t("agents.createAgent")} onPress={() => navigation.navigate(ScreenNames.Agents)} />
        </View>

        <PageSection title={chatgpt.name}>
          <Steps
            items={[
              t("connect.chatgptAdd"),
              t("connect.nameAndPaste"),
              t("connect.askToUse", { app: chatgpt.name }),
            ]}
          />
          <PageRow
            label={t("connect.openSettings", { app: chatgpt.name })}
            onPress={() => openExternalLink(chatgpt.settingsUrl)}
            external
          />
          <PageRow
            label={t("connect.readGuide", { app: chatgpt.name })}
            onPress={() => navigation.navigate(ScreenNames.ConnectChatGPT)}
          />
        </PageSection>

        <PageSection title={claude.name}>
          <Steps
            items={[
              t("connect.openSettings", { app: claude.name }),
              t("connect.nameAndPaste"),
              t("connect.claudeEnable"),
            ]}
          />
          <PageRow
            label={t("connect.openSettings", { app: claude.name })}
            onPress={() => openExternalLink(claude.settingsUrl)}
            external
          />
          <PageRow
            label={t("connect.readGuide", { app: claude.name })}
            onPress={() => navigation.navigate(ScreenNames.ConnectClaude)}
          />
        </PageSection>

        <PageSection title={t("connect.keysTitle")}>
          <Text style={styles.sectionBody}>{t("connect.keysBody")}</Text>
          <PageRow
            label={t("connect.keysMake")}
            onPress={() => openExternalLink(PERSONAL_KEYS_URL)}
            external
          />
          <PageRow
            label={t("connect.manageLinked")}
            onPress={() => openExternalLink(ACCOUNT_CONNECTIONS_URL)}
            external
          />
        </PageSection>

        <Text style={styles.footer}>{t("connect.otherClients")}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  intro: { paddingHorizontal: 16, paddingTop: 8 },
  title: { color: "#FFFFFF", fontSize: 26, fontWeight: "700", letterSpacing: -0.4 },
  subtitle: { color: "#A1A1AA", fontSize: 15, lineHeight: 22, marginTop: 8 },
  urlRow: { flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 16, marginTop: 20 },
  urlLabel: { color: "#A1A1AA", fontSize: 13 },
  urlText: { color: "#FFFFFF", fontSize: 14, fontFamily: "monospace", marginTop: 2, lineHeight: 19 },
  agents: { marginHorizontal: 16, marginTop: 20, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  agentTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  agentBody: { color: "#A1A1AA", fontSize: 13, lineHeight: 19, marginTop: 6 },
  steps: { paddingBottom: 8, gap: 10 },
  stepRow: { flexDirection: "row", gap: 8 },
  stepNum: { color: "#71717A", fontSize: 14, fontWeight: "700", minWidth: 18 },
  stepText: { flex: 1, color: "#D4D4D8", fontSize: 14, lineHeight: 20 },
  footer: { color: "#71717A", fontSize: 13, lineHeight: 19, marginHorizontal: 20, marginTop: 20 },
  sectionBody: { color: "#D4D4D8", fontSize: 14, lineHeight: 20, paddingBottom: 8 },
});
