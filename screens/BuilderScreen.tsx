/**
 * BuilderScreen — riftn.com/builder
 *
 * As on web: start from an example or describe your own. Building opens the
 * new app's own screen (BuilderPreviewScreen), where the app stays in view
 * while its owner asks for changes. The same apps can be built and changed by
 * asking @assistant in Messages.
 */
import React, { useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { SvgXml } from "react-native-svg";
import { Image } from "expo-image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ScreenHeader from "../components/ScreenHeader";
import { PageTabs, ScenePane, usePageTop, useSideGap } from "../components/page/PageKit";
import BuilderComposer from "../components/Builder/BuilderComposer";
import BuilderModelCard from "../components/Builder/BuilderModelCard";
import { useBuilderAsk } from "../hooks/useBuilderAsk";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useSurfaceDraft } from "../hooks/useSurfaceDraft";
import { useAuthActions, useAuthState } from "../context/AuthContext";
import { BUILDER_CATEGORIES, BUILDER_EXAMPLES, type BuilderCategory } from "../libs/builder-examples";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { builderApi } from "../services/builder.service";
import { fetchBuilderShowcase } from "../services/miniapps.service";

export default function BuilderScreen() {
  const { t } = useTranslation();
  const pageTop = usePageTop(12);
  const side = useSideGap();
  const keyboardOffset = useKeyboardOffset();
  const nav = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { requireAuth } = useAuthActions();
  const { isSignedIn } = useAuthState();
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useSurfaceDraft("screens/BuilderScreen.tsx:prompt", "");
  const [category, setCategory] = useState<BuilderCategory | "all">("all");
  const inputRef = useRef<TextInput>(null);
  const { ask, sending, topUpSheet } = useBuilderAsk();
  const { data: showcase } = useQuery({ queryKey: ["builder-showcase"], queryFn: fetchBuilderShowcase, staleTime: 300_000 });
  const { data: mine } = useQuery({ queryKey: ["builder-mine"], queryFn: () => builderApi.list(), enabled: isSignedIn, staleTime: 60_000, retry: false });

  const build = (text: string, model?: string) =>
    requireAuth(() => {
      void ask(async () => {
        const { projectId } = await builderApi.create(text, model);
        setPrompt.complete(prompt, "");
        queryClient.invalidateQueries({ queryKey: ["builder-mine"] });
        nav.navigate(ScreenNames.BuilderPreview, { id: projectId });
      });
    });

  return (
    <View className="bg-theme-background" style={styles.screen}>
      <ScreenHeader title={t("creator.toolBuilder")} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: side, paddingTop: pageTop, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <ScenePane gutter={side}>
            <Text accessibilityRole="header" style={styles.title}>{t("builder.studioTitle")}</Text>
            <View style={styles.tabs}>
              <PageTabs
                value={category}
                onChange={setCategory}
                tabs={(["all", ...BUILDER_CATEGORIES] as const).map((id) => ({ id, label: t(`builder.category.${id}`) }))}
              />
            </View>
            <View style={styles.grid}>
              {BUILDER_EXAMPLES.filter((example) => category === "all" || example.category === category).map((example) => (
                <Pressable
                  key={example.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setPrompt(t(`builder.example.${example.id}.prompt`));
                    inputRef.current?.focus();
                  }}
                  style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
                >
                  <View style={styles.art}><SvgXml xml={example.art} width="100%" height="100%" /></View>
                  <Text style={styles.name} numberOfLines={1}>{t(`builder.example.${example.id}.name`)}</Text>
                </Pressable>
              ))}
            </View>
          </ScenePane>

          {!!mine?.projects.length && (
            <ScenePane gutter={side} style={{ marginTop: 16 }} openStyle={{ marginTop: 32 }}>
              <Text style={styles.heading}>{t("builder.yourApps")}</Text>
              {mine.projects.slice(0, 12).map((app) => (
                <Pressable
                  key={app.id}
                  accessibilityRole="button"
                  onPress={() => nav.navigate(ScreenNames.BuilderPreview, { id: app.id })}
                  style={({ pressed }) => [styles.mine, pressed && { opacity: 0.85 }]}
                >
                  <View style={styles.emoji}><Text style={{ fontSize: 20 }}>{app.emoji}</Text></View>
                  <Text style={styles.mineName} numberOfLines={1}>{app.version > 0 ? app.name : t("builder.newApp")}</Text>
                </Pressable>
              ))}
            </ScenePane>
          )}

          {!!showcase?.length && (
            <ScenePane gutter={side} style={{ marginTop: 16 }} openStyle={{ marginTop: 32 }}>
              <View style={styles.headingRow}>
                <Text style={[styles.heading, { marginBottom: 0 }]}>{t("builder.builtThisWeek")}</Text>
                <Pressable accessibilityRole="link" onPress={() => nav.navigate(ScreenNames.Apps)} hitSlop={12}>
                  <Text style={styles.seeAll}>{t("builder.seeAllApps")}</Text>
                </Pressable>
              </View>
              <View style={styles.grid}>
                {showcase.map((app) => (
                  <Pressable
                    key={app.slug}
                    accessibilityRole="button"
                    onPress={() => nav.navigate(ScreenNames.MiniApp, { slug: app.slug, from: "store" })}
                    style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
                  >
                    <View style={[styles.art, { backgroundColor: app.splash_background_color ?? "rgba(128,128,128,0.2)" }]}>
                      {app.icon_url ? <Image source={{ uri: app.icon_url }} style={styles.icon} /> : null}
                    </View>
                    <Text style={styles.name} numberOfLines={1}>{app.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScenePane>
          )}

          <BuilderModelCard />
        </ScrollView>
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12 }}>
          <BuilderComposer
            inputRef={inputRef}
            value={prompt}
            onChange={setPrompt}
            onSend={build}
            placeholder={t("builder.describeOwn")}
            action={t("builder.build")}
            sending={sending}
          />
        </View>
      </KeyboardAvoidingView>
      {topUpSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  title: { color: "#fff", fontSize: 26, lineHeight: 32, fontWeight: "700" },
  tabs: { marginHorizontal: -12, marginTop: 8, marginBottom: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 16 },
  tile: { width: "48.5%" },
  art: { aspectRatio: 10 / 7, alignItems: "center", justifyContent: "center", borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  icon: { width: 56, height: 56, borderRadius: 12 },
  name: { color: "#fff", fontSize: 14, fontWeight: "600", marginTop: 8 },
  heading: { color: "#fff", fontSize: 18, fontWeight: "700", marginBottom: 8 },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  seeAll: { color: "#a1a1aa", fontSize: 14 },
  mine: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  emoji: { width: 40, height: 40, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)" },
  mineName: { flex: 1, color: "#fff", fontSize: 14, fontWeight: "600" },
});
