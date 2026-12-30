/**
 * ConnectGuideScreen
 * ==================
 * Native port of the web ConnectChatGPTPage (/connect/chatgpt) and
 * ConnectClaudePage (/connect/claude). The two pages are the same layout with
 * a different assistant, so one component serves both routes and reads which
 * assistant from the route name.
 */
import React from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { KitButton, PageSection, usePageTop } from "../components/page/PageKit";
import { PageRow } from "../components/page/PageRow";
import ScreenHeader from "../components/ScreenHeader";
import { openExternalLink } from "../libs/links.utils";
import { ScreenNames } from "../navigation/ScreenNames";
import { AI_APPS } from "../config/connect-ai";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

export default function ConnectGuideScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageTop = usePageTop();
  const navigation = useNavigation<any>();
  const route = useRoute();
  const isClaude = route.name === ScreenNames.ConnectClaude;
  const ai = isClaude ? AI_APPS.claude : AI_APPS.chatgpt;
  const other = isClaude ? AI_APPS.chatgpt : AI_APPS.claude;
  const app = ai.name;

  const steps = isClaude ? [
    { title: t("connect.claudeStep1"), body: t("connect.claudeAdd") },
    { title: t("connect.claudeStep2"), body: t("connect.claudeStep2Body") },
    { title: t("connect.claudeStep3"), body: t("connect.claudeStep3Body") },
  ] : [
    { title: t("connect.step1Title", { app }), body: t("connect.step1Body", { app }) },
    { title: t("connect.step2Title"), body: t("accountConnect.chatgptInstructions") },
    { title: t("connect.step3Title"), body: t("connect.step3Body", { app }) },
  ];
  // ChatGPT can't pay, so it gets no prompts that spend Tokens.
  const prompts = [t("connect.try1"), t("connect.try2"), t("connect.try3"), t("connect.try5"), ...(isClaude ? [t("connect.try4"), t("connect.try6")] : [t("accountConnect.profilePrompt")])];
  const faqs = [
    { q: t("connect.faqFreeQ", { app }), a: isClaude ? t("connect.claudeFaqFree") : t("connect.faqFreeA", { app }) },
    { q: t("connect.faqWhatQ"), a: isClaude ? t("connect.claudeFaqCan") : t("accountConnect.what") },
    {
      q: t("connect.faqAccountQ"),
      a: t('accountConnect.account'),
    },
  ];

  return (
    <View style={styles.root}>
      <ScreenHeader title={t("connect.guideTitle", { app })} />
      <ScrollView
        contentContainerStyle={{ paddingTop: pageTop, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
      >
        <PageSection>
          <Text style={styles.body}>{t("connect.canDo")}</Text>
          <View style={styles.actions}>
            <KitButton label={t(isClaude ? "connect.addTo" : "connect.openIn", { app })} onPress={() => openExternalLink(ai.appUrl)} />
            <KitButton variant="quiet" label={t("connect.linkedApps")} onPress={() => navigation.navigate(ScreenNames.Connect)} />
          </View>
        </PageSection>

        <PageSection rows title={t("connect.setupSteps")}>
          {steps.map((s, i) => (
            <View key={i} style={[styles.step, i > 0 && styles.line]}>
              <Text style={styles.stepNum}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{s.title}</Text>
                <Text style={[styles.body, styles.under]}>{s.body}</Text>
              </View>
            </View>
          ))}
        </PageSection>

        <PageSection rows title={t("connect.promptsToTry")}>
          {prompts.map((p, i) => (
            <Text key={i} selectable style={[styles.prompt, i > 0 && styles.line]}>{p}</Text>
          ))}
        </PageSection>

        <PageSection rows title={t("connect.faq")}>
          {faqs.map((f, i) => (
            <View key={i} style={[styles.faq, i > 0 && styles.line]}>
              <Text style={styles.name}>{f.q}</Text>
              <Text style={[styles.body, styles.under]}>{f.a}</Text>
            </View>
          ))}
        </PageSection>

        <PageSection>
          <PageRow
            label={t("connect.readGuide", { app: other.name })}
            onPress={() => navigation.navigate(isClaude ? ScreenNames.ConnectChatGPT : ScreenNames.ConnectClaude)}
          />
        </PageSection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  body: { color: "#A1A1AA", fontSize: 14, lineHeight: 20 },
  under: { marginTop: 4 },
  name: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12 },
  stepNum: { width: 16, color: "#A1A1AA", fontSize: 15, lineHeight: 20, fontWeight: "600" },
  faq: { paddingVertical: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  prompt: { color: "#D4D4D8", fontSize: 14, lineHeight: 20, paddingVertical: 12 },
});
