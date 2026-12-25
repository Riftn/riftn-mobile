/**
 * ConnectGuideScreen
 * ==================
 * Native port of the web ConnectChatGPTPage (/connect/chatgpt) and
 * ConnectClaudePage (/connect/claude). The two pages are the same layout with
 * a different assistant, so one component serves both routes and reads which
 * assistant from the route name.
 */
import React from "react";
import { View, Text, ScrollView, Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { openExternalLink } from "../libs/links.utils";
import { ScreenNames } from "../navigation/ScreenNames";
import { ACCOUNT_CONNECTIONS_URL, AI_APPS } from "../config/connect-ai";

export default function ConnectGuideScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute();
  const isClaude = route.name === ScreenNames.ConnectClaude;
  const ai = isClaude ? AI_APPS.claude : AI_APPS.chatgpt;
  const other = isClaude ? AI_APPS.chatgpt : AI_APPS.claude;
  const app = ai.name;

  const steps = [
    { title: t("connect.step1Title", { app }), body: t("connect.step1Body", { app }) },
    { title: t("connect.step2Title"), body: t('accountConnect.step') },
    { title: t("connect.step3Title"), body: t("connect.step3Body", { app }) },
  ];
  const prompts = [t("connect.prompt1"), t("connect.prompt2"), t("connect.prompt3"), t('accountConnect.profilePrompt'), t('accountConnect.generatePrompt'), t('accountConnect.libraryPrompt')];
  const faqs = [
    { q: t("connect.faqFreeQ", { app }), a: t("connect.faqFreeA", { app }) },
    { q: t("connect.faqWhatQ"), a: t('accountConnect.what') },
    {
      q: t("connect.faqAccountQ"),
      a: t('accountConnect.account'),
    },
  ];

  const openButton = (
    <Pressable
      onPress={() => openExternalLink(ai.appUrl)}
      accessibilityRole="link"
      style={({ pressed }) => [styles.openBtn, pressed && { opacity: 0.85 }]}
    >
      <Text style={styles.openText}>{t("connect.openIn", { app })}</Text>
      <Icon name="ArrowUpRight" size={16} color="#000000" />
    </Pressable>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader title={t("nav.connectAi")} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>{t("connect.guideTitle", { app })}</Text>
        <Text style={styles.subtitle}>{t('accountConnect.intro')}</Text>
        {openButton}
        <Pressable onPress={() => openExternalLink(ACCOUNT_CONNECTIONS_URL)} accessibilityRole="link" style={styles.otherBtn}>
          <Text style={styles.otherText}>{t('accountConnect.manage')}</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>{t("connect.setupSteps")}</Text>
        {steps.map((s, i) => (
          <View key={i} style={styles.step}>
            <Text style={styles.stepNum}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{s.title}</Text>
              <Text style={styles.cardBody}>{s.body}</Text>
            </View>
          </View>
        ))}

        <Text style={styles.sectionTitle}>{t("connect.promptsToTry")}</Text>
        {prompts.map((p, i) => (
          <Text key={i} selectable style={[styles.promptText, i > 0 && styles.line]}>{p}</Text>
        ))}

        <Text style={styles.sectionTitle}>{t("connect.faq")}</Text>
        {faqs.map((f, i) => (
          <View key={i} style={[styles.faq, i > 0 && styles.line]}>
            <Text style={styles.cardTitle}>{f.q}</Text>
            <Text style={styles.cardBody}>{f.a}</Text>
          </View>
        ))}

        <View style={{ marginTop: 28 }}>
          {openButton}
          <Pressable
            onPress={() =>
              navigation.navigate(isClaude ? ScreenNames.ConnectChatGPT : ScreenNames.ConnectClaude)
            }
            accessibilityRole="button"
            style={({ pressed }) => [styles.otherBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.otherText}>{t("connect.readGuide", { app: other.name })}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  title: { color: "#FFFFFF", fontSize: 26, fontWeight: "700", letterSpacing: -0.4, marginTop: 8 },
  subtitle: { color: "#A1A1AA", fontSize: 15, lineHeight: 22, marginTop: 8 },
  openBtn: {
    marginTop: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 13,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
  },
  openText: { color: "#000000", fontSize: 15, fontWeight: "700" },
  sectionTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "700", marginTop: 32, marginBottom: 12 },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 10 },
  stepNum: { width: 16, color: "#A1A1AA", fontSize: 15, lineHeight: 20, fontWeight: "600" },
  faq: { paddingVertical: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  cardTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  cardBody: { color: "#A1A1AA", fontSize: 14, lineHeight: 20, marginTop: 4 },
  promptText: { color: "#D4D4D8", fontSize: 14, lineHeight: 20, paddingVertical: 12 },
  otherBtn: {
    marginTop: 10,
    alignItems: "center",
    paddingVertical: 13,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  otherText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
});
