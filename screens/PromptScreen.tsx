import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import ScreenHeader from '../components/ScreenHeader';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { useSwipeBackAction } from '../hooks/useSwipeBack';
/**
 * PromptScreen
 * ============
 * Native port of web's feed-prompting flow. On web this is two pieces:
 * `pages/PromptLanding.tsx` (the "What do you want to see?" landing) which
 * redirects to `/app?prompt=…`, and `components/app/feeds/PromptFlowModal.tsx`
 * which then runs input, then tune, and writes the resulting categories back
 * onto the home feed.
 *
 * Mobile has no equivalent of a URL query param handoff, so both halves live
 * here: the landing collects the prompt, the same two stages run in place,
 * and Save applies the result to HomeScreen via `promptFeedEvents`.
 *
 * One real difference from web: web's home feed holds `selectedCategories`
 * (an array), so it saves every category with weight > 0. Mobile's feed holds a
 * single `selectedCategory` string, so Save applies the highest-weighted one.
 * The sliders still tune the mix — they decide which category wins.
 *
 * Voice input: web uses the browser SpeechRecognition API, which React Native
 * has no equivalent for, so the landing here has no mic button.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  BackHandler,
} from "react-native";
import Slider from "@react-native-community/slider";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import { ScreenNames } from "../navigation/ScreenNames";
import { getCategoriesCached } from "../services/nft.service";
import { scorePromptAgainstCategories, CategoryWeight } from "../libs/promptFeed";
import { promptFeedEvents } from "../libs/eventBus";
import { storage } from "../libs/storage";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useNoPageSwipeWhileTyping } from "../hooks/useNoPageSwipeWhileTyping";
import { useAppTheme } from "../context/ThemeContext";
import { MINIMAL_HAIRLINE, minimalRow } from "../theme/minimal";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import LoadErrorState from "../components/ui/LoadErrorState";
import { KitButton, SceneGlass, ScenePane, useSideGap, useFlatPage } from "../components/page/PageKit";

type Stage = "input" | "tune";

/** Same five suggestion slots as web's SUGGESTION_KEYS. */
const SUGGESTION_KEYS = [
  "promptFeed.suggestion1",
  "promptFeed.suggestion2",
  "promptFeed.suggestion3",
  "promptFeed.suggestion4",
  "promptFeed.suggestion5",
] as const;

export default function PromptScreen() {
  // The header is a sibling of the KeyboardAvoidingView inside the root View,
  // and the view measures itself from that parent, so the header is already
  // counted. Adding its height here left a 48pt gap above the keyboard.
  const keyboardOffset = useKeyboardOffset();
  useNoPageSwipeWhileTyping();
  // Minimal: the suggestion cards become a hairline-ruled list; the composer
  // and buttons keep their fill.
  const { isMinimal } = useAppTheme();
  const side = useSideGap();
  const flat = useFlatPage();
  const navigation = useNavigation<any>();
  const { t } = useTranslation();

  const [stage, setStage] = useState<Stage>("input");
  const [text, setText] = useSurfaceDraft("screens/PromptScreen.tsx:text", "");
  const [weights, setWeights] = useState<CategoryWeight[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  // True once a load has finished, found or not, so the tune step can tell
  // "still loading" from "nothing came back".
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const inputRef = useRef<TextInput>(null);

  const handleBack = useCallback(() => {
    if (stage !== "input") setStage("input");
    else if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate(ScreenNames.Root, { screen: ScreenNames.Home }, { pop: true });
    return true;
  }, [navigation, stage]);

  useSwipeBackAction(handleBack);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", handleBack);
    return () => subscription.remove();
  }, [handleBack]));

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const loadCategories = useCallback(async (force?: boolean) => {
    setCategoriesLoaded(false);
    try {
      const list = await getCategoriesCached(force ? { forceRefresh: true } : undefined);
      if (mountedRef.current && Array.isArray(list)) {
        setCategories(list.filter((c) => typeof c === "string" && c.trim().length > 0));
      }
    } catch {
    } finally {
      if (mountedRef.current) setCategoriesLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  // If we reached `tune` before categories arrived (race), recompute on arrival.
  useEffect(() => {
    if (stage === "tune" && weights.length === 0 && categories.length > 0 && text.trim()) {
      setWeights(scorePromptAgainstCategories(text, categories));
    }
  }, [stage, weights.length, categories, text]);

  const submit = useCallback(
    (value?: string) => {
      const v = (value ?? text).trim();
      if (!v) return;
      setText(v);
      setWeights(scorePromptAgainstCategories(v, categories));
      setStage("tune");
    },
    [text, setText, categories],
  );

  const handleWeightChange = useCallback((id: string, weight: number) => {
    setWeights((prev) => prev.map((w) => (w.id === id ? { ...w, weight: Math.round(weight) } : w)));
  }, []);

  const topCategory = useMemo(() => {
    const positive = weights.filter((w) => w.weight > 0);
    if (positive.length === 0) return undefined;
    return positive.reduce((best, w) => (w.weight > best.weight ? w : best)).name;
  }, [weights]);

  const handleSave = useCallback(() => {
    // Persist so a cold start keeps the tuned feed, and emit so the already
    // mounted HomeScreen picks it up now.
    try { storage.set("dehub:defaultCategory", topCategory ?? ""); } catch {}
    promptFeedEvents.chooseCategory(topCategory);
    navigation.navigate(ScreenNames.Root, { screen: ScreenNames.Home }, { pop: true });
  }, [topCategory, navigation]);

  return (
    // No insets.top here. This screen lives inside the navigator, and the
    // navigator is already wrapped in a full-edge <SafeAreaView> in App.tsx's
    // BootGate, so adding the device inset again counted the notch twice and
    // left a dead band above the header — the same trap AppDrawer hit.
    <View className="bg-theme-background" style={styles.root}>
      <ScreenHeader title={t("nav.feedBuilder", "Feed Builder")} icon="wand" onBackPress={handleBack} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={keyboardOffset}
      >
        <ScrollView
          contentContainerStyle={[styles.body, { paddingHorizontal: side }, !flat && { paddingTop: 4 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {stage === "input" && (
            <>
              <ScenePane openStyle={styles.introOpen} style={styles.intro} gutter={side}>
                <Text style={styles.title}>{t("promptFeed.headline")}</Text>
                <Text style={styles.subtitle}>
                  {t("promptFeed.subheadline")}
                </Text>
              </ScenePane>

              <View style={styles.composer}>
                <SceneGlass radius={12} />
                <TextInput
                  ref={inputRef}
                  value={text}
                  onChangeText={setText}
                  placeholder={t("promptFeed.placeholder")}
                  placeholderTextColor="#52525B"
                  style={styles.input}
                  multiline
                  autoFocus
                  returnKeyType="send"
                  onSubmitEditing={() => submit()}
                />
                <Pressable
                  onPress={() => submit()}
                  disabled={!text.trim()}
                  style={[styles.sendBtn, !text.trim() && styles.sendBtnDisabled]}
                >
                  <Icon name="ArrowUp" size={18} color="#000000" />
                </Pressable>
              </View>

              <View style={[styles.suggestions, isMinimal && styles.minimalSuggestions, !flat && { marginTop: 10 }]}>
                {SUGGESTION_KEYS.map((k) => {
                  const label = t(k);
                  return (
                    <Pressable
                      key={k}
                      style={[styles.suggestion, isMinimal && minimalRow]}
                      onPress={() => submit(label)}
                    >
                      <SceneGlass radius={12} />
                      <Text style={styles.suggestionText}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <KitButton
                variant="quiet"
                label={t("promptFeed.skip")}
                onPress={() => navigation.navigate(ScreenNames.Root, { screen: ScreenNames.Home }, { pop: true })}
                style={{ marginTop: 16 }}
              />
            </>
          )}

          {stage === "tune" && (
            <View style={styles.tune}>
              <ScenePane openStyle={styles.introOpen} style={styles.intro} gutter={side}>
                <Text style={styles.title}>{t("promptFeed.timelineReady")}</Text>
              </ScenePane>
              {weights.length === 0 ? (
                categoriesLoaded && categories.length === 0 ? (
                  <LoadErrorState onRetry={() => loadCategories(true)} gutter={side} />
                ) : (
                  <PageContentSkeleton style={{ marginTop: 24 }} />
                )
              ) : (
                <ScenePane style={styles.sliders} gutter={side}>
                  {weights.map((w) => (
                    <View key={w.id} style={styles.sliderRow}>
                      <Text style={styles.sliderLabel} numberOfLines={1}>
                        {w.name}
                      </Text>
                      <Slider
                        style={styles.slider}
                        minimumValue={0}
                        maximumValue={100}
                        step={1}
                        value={w.weight}
                        onValueChange={(v) => handleWeightChange(w.id, v)}
                        minimumTrackTintColor="#FFFFFF"
                        maximumTrackTintColor="rgba(255,255,255,0.15)"
                        thumbTintColor="#FFFFFF"
                      />
                      <Text style={styles.sliderValue}>{w.weight}%</Text>
                    </View>
                  ))}
                </ScenePane>
              )}

              {/* With no weights Save would store "" and clear the home category. */}
              <KitButton
                label={t("promptFeed.save")}
                icon={<Icon name="Check" size={17} />}
                onPress={handleSave}
                disabled={weights.length === 0}
                style={{ marginTop: 16, alignSelf: "stretch" }}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    // Symmetric padding now that the root no longer double-counts the notch —
    // without a top pad the back button sat flush against the status bar.
    paddingTop: 8,
    paddingBottom: 8,
  },
  backBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },

  body: { paddingTop: 28, paddingBottom: TAB_BAR_PAGE_END, alignItems: "center" },
  intro: { width: "100%", alignItems: "center" },
  introOpen: { marginBottom: 16 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", textAlign: "center" },
  subtitle: {
    color: "#A1A1AA",
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
  },

  composer: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  input: { flex: 1, color: "#FFFFFF", fontSize: 15, maxHeight: 140, padding: 0 },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: { opacity: 0.35 },

  suggestions: { width: "100%", gap: 8, marginTop: 22 },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  // Rows butt up; a top rule closes the list above the first one.
  minimalSuggestions: { gap: 0, borderTopWidth: 1, borderTopColor: MINIMAL_HAIRLINE },
  suggestionText: { color: "#D4D4D8", fontSize: 13, flex: 1, lineHeight: 18 },

  tune: { width: "100%", alignItems: "center" },
  sliders: { width: "100%", gap: 14, marginTop: 4 },
  sliderRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  sliderLabel: { color: "#FFFFFF", fontSize: 13, width: 104 },
  slider: { flex: 1, height: 32 },
  sliderValue: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11.5,
    width: 38,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
});
