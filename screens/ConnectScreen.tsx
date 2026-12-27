/**
 * ConnectScreen
 * =============
 * Native port of the web ConnectPage (/connect): Riftn with every AI app on one
 * line under it, the switches of the chosen one, and rows for the rest. The
 * guide for each assistant is ConnectGuideScreen.
 */
import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { KitButton, PageSection, usePageTop } from "../components/page/PageKit";
import { PageRow } from "../components/page/PageRow";
import { Collapsible } from "../components/ui/Collapsible";
import ScreenHeader from "../components/ScreenHeader";
import PlugIn from "../components/Connect/PlugIn";
import WhatTheyDid from "../components/Connect/WhatTheyDid";
import { useAuthActions, useAuthState } from "../context/AuthContext";
import { toastError, toastSuccess } from "../libs";
import { openExternalLink } from "../libs/links.utils";
import { ScreenNames } from "../navigation/ScreenNames";
import { AI_APPS, MCP_URL, PERSONAL_KEYS_URL } from "../config/connect-ai";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

type Fold = "did" | "ask" | "other" | "help";

export default function ConnectScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageTop = usePageTop();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const [open, setOpen] = useState<Fold | null>(null);
  const fold = (id: Fold) => ({ open: open === id, onPress: () => setOpen((now) => (now === id ? null : id)) });
  const prompts = [t("connect.try1"), t("connect.try2"), t("connect.try3"), t("connect.try5"), t("connect.try4"), t("connect.try6")];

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
        contentContainerStyle={{ paddingTop: pageTop, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
      >
        <PlugIn />

        <PageSection>
          {isSignedIn ? (
            <PageRow label={t("accountConnect.whatTheyDid")} {...fold("did")} />
          ) : (
            <PageRow label={t("accountConnect.signIn")} onPress={() => requireAuth(() => {})} />
          )}
          {isSignedIn && <Collapsible open={open === "did"} style={styles.body}><WhatTheyDid /></Collapsible>}

          <View style={styles.line}><PageRow label={t("plugIn.ask")} {...fold("ask")} /></View>
          <Collapsible open={open === "ask"} style={styles.body}>{prompts.map((prompt, i) => <Text key={i} selectable style={styles.text}>{prompt}</Text>)}</Collapsible>

          <View style={styles.line}><PageRow label={t("plugIn.keys")} onPress={() => openExternalLink(PERSONAL_KEYS_URL)} external /></View>

          <View style={styles.line}><PageRow label={t("plugIn.other")} {...fold("other")} /></View>
          <Collapsible open={open === "other"} style={[styles.body, styles.address]}>
            <View style={styles.fill}>
              <Text style={styles.small}>{t("plugIn.address")}</Text>
              <Text selectable style={styles.url}>{MCP_URL}</Text>
            </View>
            <KitButton variant="quiet" label={t("common.copy")} onPress={copyUrl} />
          </Collapsible>

          <View style={styles.line}><PageRow label={t("plugIn.help")} {...fold("help")} /></View>
          <Collapsible open={open === "help"} style={styles.body}>
            <Text style={styles.text}>{t("connect.chatgptAdd")}</Text>
            <PageRow label={t("connect.readGuide", { app: AI_APPS.chatgpt.name })} onPress={() => navigation.navigate(ScreenNames.ConnectChatGPT)} />
            <PageRow label={t("connect.readGuide", { app: AI_APPS.claude.name })} onPress={() => navigation.navigate(ScreenNames.ConnectClaude)} />
          </Collapsible>
        </PageSection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  body: { gap: 10, paddingTop: 2, paddingBottom: 14 },
  address: { flexDirection: "row", alignItems: "center", gap: 12 },
  fill: { flex: 1, minWidth: 0 },
  text: { color: "#D4D4D8", fontSize: 14, lineHeight: 20 },
  small: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  url: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontFamily: "monospace", marginTop: 2 },
});
