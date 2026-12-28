import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
/**
 * BuilderScreen — dehub.io/builder
 *
 * A lander, as on web. Building happens in Messages: @assistant takes the
 * request in the user's DM, builds the app and posts the link back in the same
 * thread, where a reply changes it. So this screen explains the idea and hands
 * whatever is typed here straight to that DM, sent, which keeps every build and
 * every change in the user's messages rather than in a second inbox here.
 *
 * BuilderPreviewScreen stays: that is where the links the bot sends open.
 */
import React, { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, ScenePane, useKitColors, useSideGap, usePageTop } from "../components/page/PageKit";
import Icon from "../components/ui/Icon";
import LiquidGlass from "../components/ui/LiquidGlass";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useAuthActions, useAuthState } from "../context/AuthContext";
import BuilderModelCard from "../components/Builder/BuilderModelCard";
import { ASSISTANT_ADDRESS, ASSISTANT_USERNAME } from "../libs/assistant";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { Image } from "expo-image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { builderApi } from "../services/builder.service";
import { fetchBuilderShowcase } from "../services/miniapps.service";
import { SceneGlass } from "../components/page/tileGlass";

const EXAMPLE_KEYS = ["builder.example1", "builder.example2", "builder.example3"] as const;

/**
 * The speed dial under the prompt. Each stop is one model from the builder's
 * menu; the price beside it is the live per-prompt quote once signed in.
 */
const TIERS = [
  { key: "builder.tierFast", family: "anthropic/claude-haiku-" },
  { key: "builder.tierBalanced", family: "anthropic/claude-sonnet-" },
  { key: "builder.tierBest", family: "anthropic/claude-opus-" },
] as const;

const usd = (value: number) =>
  value.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: value > 0 && value < 0.1 ? 3 : 2,
  });

export default function BuilderScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageTop = usePageTop(12);
  const keyboardOffset = useKeyboardOffset();
  const nav = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { requireAuth } = useAuthActions();
  const [prompt, setPrompt] = useSurfaceDraft("screens/BuilderScreen.tsx:prompt", "");
  const inputRef = useRef<TextInput>(null);
  const page = useRef<ScrollView>(null);
  /** Where the box you type in ends, Send button included. */
  const boxEnd = useRef(0);
  const side = useSideGap();
  const { isSignedIn } = useAuthState();
  const queryClient = useQueryClient();
  // Null until a stop is tapped: the saved model stands until then.
  const [stop, setStop] = useState<string | null>(null);
  const { data: pricing } = useQuery({
    queryKey: ["builder-pricing"],
    queryFn: () => builderApi.pricing(),
    enabled: isSignedIn,
    staleTime: 60_000,
    retry: false,
  });
  const { data: showcase } = useQuery({ queryKey: ["builder-showcase"], queryFn: fetchBuilderShowcase, staleTime: 300_000 });

  // A model picked in the list below is the newer choice: it takes over from
  // a tapped stop. The first answer from the server does not, or signing in
  // would undo a stop tapped before it.
  const savedModel = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (savedModel.current && pricing?.model !== savedModel.current) setStop(null);
    savedModel.current = pricing?.model;
  }, [pricing?.model]);

  const tier = stop ?? pricing?.model ?? "anthropic/claude-sonnet-";
  // A stop names a family; the server's list says which version it is today.
  const active = stop
    ? pricing?.models?.find((m) => m.id.startsWith(stop))
    : pricing?.models?.find((m) => m.id === pricing.model);

  /** Open the @assistant thread, sending `body` into it when there is one. */
  const openChat = (body?: string) => {
    requireAuth(async () => {
      // The prompt is built with whatever the dial says, so save it first.
      if (body && pricing && active && pricing.model !== active.id) {
        await builderApi.setModel(active.id).catch(() => undefined);
        queryClient.invalidateQueries({ queryKey: ["builder-pricing"] });
      }
      nav.navigate(ScreenNames.Chat, {
        targetAddress: ASSISTANT_ADDRESS,
        title: `@${ASSISTANT_USERNAME}`,
        targetUser: { username: ASSISTANT_USERNAME, address: ASSISTANT_ADDRESS },
        ...(body ? { autoSendText: body } : {}),
      });
      if (body) setPrompt.complete(prompt, "");
    });
  };

  const send = () => {
    const text = prompt.trim();
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    openChat(text);
  };

  const canSend = !!prompt.trim();
  const kit = useKitColors();

  return (
    <View className="bg-theme-background" style={styles.screen}>
      <ScreenHeader title={t("creator.toolBuilder")} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
        <ScrollView
          ref={page}
          // The keyboard is up: the Send button stays above it.
          onLayout={({ nativeEvent }) => {
            const hidden = boxEnd.current + 12 - nativeEvent.layout.height;
            if (hidden > 0 && inputRef.current?.isFocused()) page.current?.scrollTo({ y: hidden, animated: true });
          }}
          contentContainerStyle={{ paddingHorizontal: side, paddingTop: pageTop, paddingBottom: insets.bottom + 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <ScenePane gutter={side}>
            <Text style={styles.title}>{t("builder.landerTitle")}</Text>
            <Text style={styles.subtitle}>{t("builder.landerSubtitle")}</Text>
          </ScenePane>

          <View
            style={{ marginTop: kit.flat ? 22 : 0 }}
            onLayout={({ nativeEvent }) => { boxEnd.current = nativeEvent.layout.y + nativeEvent.layout.height; }}
          >
          <LiquidGlass className="rounded-2xl">
            <View style={styles.composer}>
              <TextInput
                ref={inputRef}
                value={prompt}
                onChangeText={setPrompt}
                placeholder={t("builder.promptPlaceholder")}
                placeholderTextColor="#7a7a80"
                multiline
                maxLength={2000}
                style={styles.input}
              />
              <View style={styles.dialRow}>
                <View accessibilityRole="radiogroup" accessibilityLabel={t("builder.modelLabel")} style={styles.dial}>
                  {TIERS.map(({ key, family }) => {
                    const on = tier.startsWith(family);
                    return (
                      <Pressable
                        key={family}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        onPress={() => setStop(family)}
                        style={[styles.dialStop, on && { backgroundColor: kit.activeBg }]}
                      >
                        <Text style={[styles.dialText, on && { color: kit.activeInk }]}>{t(key)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              {active && (
                <Text style={styles.quote}>
                  {active.label} · {t("builder.perPrompt", { price: usd(active.typicalMicros / 1_000_000) })}
                </Text>
              )}
              <KitButton
                label={t("builder.sendToAssistant")}
                icon={<Icon name="ArrowUp" size={18} />}
                onPress={send}
                disabled={!canSend}
                style={{ alignSelf: "flex-end", marginTop: 10 }}
              />
            </View>
          </LiquidGlass>
          </View>

          <View style={styles.chips}>
            {EXAMPLE_KEYS.map((key) => (
              <Pressable
                key={key}
                onPress={() => {
                  setPrompt(t(key));
                  inputRef.current?.focus();
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.chip, pressed && { opacity: 0.7 }]}
              >
                <SceneGlass radius={8} />
                <Text style={styles.chipText}>{t(key)}</Text>
              </Pressable>
            ))}
          </View>

          {!!showcase?.length && (
            <ScenePane gutter={side} style={{ marginTop: 16 }} openStyle={{ marginTop: 32 }}>
              <View style={styles.showcaseHeader}>
                <Text style={styles.showcaseTitle}>{t("builder.builtThisWeek")}</Text>
                <Pressable accessibilityRole="link" onPress={() => nav.navigate(ScreenNames.Apps)} hitSlop={8}>
                  <Text style={styles.seeAll}>{t("builder.seeAllApps")}</Text>
                </Pressable>
              </View>
              <View style={styles.grid}>
                {showcase.map((app) => (
                  <Pressable
                    key={app.slug}
                    accessibilityRole="button"
                    onPress={() => nav.navigate(ScreenNames.MiniApp, { slug: app.slug, from: "store" })}
                    style={({ pressed }) => [styles.tile, pressed && { opacity: 0.7 }]}
                  >
                    <View style={[styles.tileArt, { backgroundColor: app.splash_background_color ?? "rgba(255,255,255,0.08)" }]}>
                      {app.icon_url ? <Image source={{ uri: app.icon_url }} style={styles.tileIcon} /> : null}
                    </View>
                    <Text style={styles.tileName} numberOfLines={1}>{app.name}</Text>
                    <Text style={styles.tileDomain} numberOfLines={1}>{app.domain}</Text>
                  </Pressable>
                ))}
              </View>
            </ScenePane>
          )}

          <BuilderModelCard />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  title: { color: "#fff", fontSize: 30, fontWeight: "800", textAlign: "center", lineHeight: 35 },
  subtitle: { color: "#c9c9ce", fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 12, paddingHorizontal: 6 },
  composer: { padding: 14 },
  input: { color: "#fff", fontSize: 17, minHeight: 64, maxHeight: 160, textAlignVertical: "top", paddingVertical: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 12 },
  chip: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.09)",
    backgroundColor: "rgba(20,20,22,0.6)",
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  chipText: { color: "#e8e8ea", fontSize: 14 },
  dialRow: { flexDirection: "row", marginTop: 10 },
  dial: {
    flexDirection: "row",
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.09)",
    backgroundColor: "rgba(255,255,255,0.04)",
    padding: 3,
  },
  dialStop: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  dialText: { color: "#949499", fontSize: 13, fontWeight: "500" },
  quote: { color: "#949499", fontSize: 12, marginTop: 6, fontVariant: ["tabular-nums"] },
  showcaseHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  showcaseTitle: { color: "#fff", fontSize: 18, fontWeight: "700" },
  seeAll: { color: "#949499", fontSize: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 14 },
  tile: { width: "48.5%" },
  tileArt: { aspectRatio: 16 / 10, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  tileIcon: { width: 48, height: 48, borderRadius: 14 },
  tileName: { color: "#fff", fontSize: 14, fontWeight: "600", marginTop: 8 },
  tileDomain: { color: "#949499", fontSize: 12, marginTop: 2 },
});
