/**
 * ConnectScreen
 * =============
 * Native port of the web ConnectPage (/connect): the MCP server URL with a
 * copy button, the apps already linked to the account, and how to add Riftn to
 * ChatGPT and Claude. The guide for each assistant is ConnectGuideScreen.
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
import LinkedApps from "../components/Connect/LinkedApps";
import { toastError, toastSuccess } from "../libs";
import { openExternalLink } from "../libs/links.utils";
import { ScreenNames } from "../navigation/ScreenNames";
import { AI_APPS, MCP_URL, PERSONAL_KEYS_URL } from "../config/connect-ai";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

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
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
      >
        <PageSection>
          <Text style={styles.lead}>{t("connect.canDo")}</Text>
          <View style={styles.urlRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.urlLabel}>{t("connect.serverUrl")}</Text>
              <Text selectable style={styles.urlText}>{MCP_URL}</Text>
            </View>
            <KitButton label={t("common.copy")} onPress={copyUrl} />
          </View>
          <Text style={styles.note}>{t("connect.otherClients")}</Text>
        </PageSection>

        <LinkedApps />

        <PageSection title={t("connect.agentsTitle")}>
          <Text style={styles.sectionBody}>{t("connect.agentsBody")}</Text>
          <PageRow label={t("agents.createAgent")} onPress={() => navigation.navigate(ScreenNames.Agents)} />
        </PageSection>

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
              t("connect.claudeAdd"),
              t("connect.claudeStep2Body"),
              t("connect.claudeStep3Body"),
            ]}
          />
          <PageRow
            label={t("connect.addTo", { app: claude.name })}
            onPress={() => openExternalLink(claude.appUrl)}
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
        </PageSection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  lead: { color: "#D4D4D8", fontSize: 14, lineHeight: 21 },
  urlRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 },
  urlLabel: { color: "#A1A1AA", fontSize: 13 },
  urlText: { color: "#FFFFFF", fontSize: 14, fontFamily: "monospace", marginTop: 2, lineHeight: 19 },
  note: { color: "#A1A1AA", fontSize: 13, lineHeight: 19, marginTop: 12 },
  steps: { paddingBottom: 8, gap: 10 },
  stepRow: { flexDirection: "row", gap: 8 },
  stepNum: { color: "#71717A", fontSize: 14, fontWeight: "700", minWidth: 18 },
  stepText: { flex: 1, color: "#D4D4D8", fontSize: 14, lineHeight: 20 },
  sectionBody: { color: "#D4D4D8", fontSize: 14, lineHeight: 20, paddingBottom: 8 },
});
