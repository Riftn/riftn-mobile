import ScreenHeader from '../components/ScreenHeader';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { useSwipeBackAction } from '../hooks/useSwipeBack';
/**
 * PromptScreen
 * ============
 * Native port of web's feed-prompting flow. On web this is two pieces:
 * `pages/PromptLanding.tsx` (the "What do you want to see?" landing) which
 * redirects to `/app?prompt=…`, and `components/app/feeds/PromptFlowModal.tsx`
 * which then runs input → analysing → tune and writes the resulting categories
 * back onto the home feed.
 *
 * Mobile has no equivalent of a URL query param handoff, so both halves live
 * here: the landing collects the prompt, the same three stages run in place,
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
  Easing,
  Animated as RNAnimated,
  BackHandler,
} from "react-native";
import Slider from "@react-native-community/slider";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "../components/ui/Icon";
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

type Stage = "input" | "analysing" | "tune";

/** Same nine orbit icons as web's ORBIT_ICONS, in the same order. */
const ORBIT_ICONS: IconName[] = [
  "Sparkles",
  "Cpu",
  "Atom",
  "Gamepad2",
  "Trophy",
  "Music2",
  "Film",
  "Image",
  "Radio",
];

/** Same five suggestion slots as web's SUGGESTION_KEYS. */
const SUGGESTION_KEYS = [
  "promptFeed.suggestion1",
  "promptFeed.suggestion2",
  "promptFeed.suggestion3",
  "promptFeed.suggestion4",
  "promptFeed.suggestion5",
] as const;

/** Web fakes the analysis with a 1400ms timer; matched here. */
const ANALYSE_MS = 1400;
const ORBIT_RADIUS = 72;

function AnalysingOrbit() {
  const spin = useRef(new RNAnimated.Value(0)).current;

  useEffect(() => {
    const loop = RNAnimated.loop(
      RNAnimated.timing(spin, {
        toValue: 1,
        duration: 8000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const counterRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-360deg"] });

  return (
    <View style={styles.orbitWrap}>
      <View style={styles.orbitRing} />
      <RNAnimated.View style={[styles.orbitLayer, { transform: [{ rotate }] }]}>
        {ORBIT_ICONS.slice(0, 6).map((name, i) => {
          const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
          const x = Math.cos(angle) * ORBIT_RADIUS;
          const y = Math.sin(angle) * ORBIT_RADIUS;
          return (
            <RNAnimated.View
              key={name}
              style={[
                styles.orbitNode,
                { transform: [{ translateX: x }, { translateY: y }, { rotate: counterRotate }] },
              ]}
            >
              <Icon name={name} size={16} color="#FFFFFF" />
            </RNAnimated.View>
          );
        })}
      </RNAnimated.View>
      <View style={styles.orbitCore}>
        <Icon name="Sparkles" size={24} color="#FFFFFF" />
      </View>
    </View>
  );
}

export default function PromptScreen() {
  // The header is a sibling of the KeyboardAvoidingView inside the root View,
  // and the view measures itself from that parent, so the header is already
  // counted. Adding its height here left a 48pt gap above the keyboard.
  const keyboardOffset = useKeyboardOffset();
  useNoPageSwipeWhileTyping();
  // Minimal: the suggestion cards become a hairline-ruled list; the composer
  // and buttons keep their fill.
  const { isMinimal } = useAppTheme();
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
  const analysisTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleBack = useCallback(() => {
    if (analysisTimer.current) clearTimeout(analysisTimer.current);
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

  useEffect(() => () => {
    if (analysisTimer.current) clearTimeout(analysisTimer.current);
  }, []);

  // Keep latest categories in a ref so the deferred timer always scores against
  // fresh data — same guard web uses via `categoriesRef`.
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;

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
      setStage("analysing");
      if (analysisTimer.current) clearTimeout(analysisTimer.current);
      analysisTimer.current = setTimeout(() => {
        setWeights(scorePromptAgainstCategories(v, categoriesRef.current));
        setStage("tune");
      }, ANALYSE_MS);
    },
    [text, setText],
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
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {stage === "input" && (
            <>
              <View style={styles.wandWrap}>
                <Icon name="Wand" size={30} color="#FFFFFF" />
              </View>
              <Text style={styles.title}>{t("promptFeed.headline")}</Text>
              <Text style={styles.subtitle}>
                {t("promptFeed.subheadline")}
              </Text>

              <View style={styles.composer}>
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

              <View style={[styles.suggestions, isMinimal && styles.minimalSuggestions]}>
                {SUGGESTION_KEYS.map((k) => {
                  const label = t(k);
                  return (
                    <Pressable
                      key={k}
                      style={[styles.suggestion, isMinimal && minimalRow]}
                      onPress={() => submit(label)}
                    >
                      <Icon name="Sparkles" size={13} color="#A1A1AA" />
                      <Text style={styles.suggestionText}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                style={styles.skip}
                onPress={() => navigation.navigate(ScreenNames.Root, { screen: ScreenNames.Home }, { pop: true })}
              >
                <Text style={styles.skipText}>
                  {t("promptFeed.skip")}
                </Text>
              </Pressable>
            </>
          )}

          {stage === "analysing" && (
            <View style={styles.analysing}>
              <AnalysingOrbit />
              <Text style={styles.analysingText}>
                {t("promptFeed.analysing")}
              </Text>
            </View>
          )}

          {stage === "tune" && (
            <View style={styles.tune}>
              <Text style={styles.title}>{t("promptFeed.timelineReady")}</Text>
              <Text style={styles.subtitle}>
                {t("promptFeed.dragToTune")}
              </Text>

              {weights.length === 0 ? (
                categoriesLoaded && categories.length === 0 ? (
                  <View style={styles.loadFailed}>
                    <Text style={styles.loadFailedText}>{t("common.failedToLoad")}</Text>
                    <Pressable
                      onPress={() => loadCategories(true)}
                      accessibilityRole="button"
                      style={styles.retryBtn}
                    >
                      <Text style={styles.retryText}>{t("common.retry")}</Text>
                    </Pressable>
                  </View>
                ) : (
                  <PageContentSkeleton style={{ marginTop: 24 }} />
                )
              ) : (
                <View style={styles.sliders}>
                  {weights.map((w, idx) => (
                    <View key={w.id} style={styles.sliderRow}>
                      <View style={styles.sliderIcon}>
                        <Icon name={ORBIT_ICONS[idx % ORBIT_ICONS.length]} size={16} color="#FFFFFF" />
                      </View>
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
                </View>
              )}

              {/* With no weights Save would store "" and clear the home category. */}
              <Pressable
                style={[styles.saveBtn, weights.length === 0 && styles.saveBtnDisabled]}
                onPress={handleSave}
                disabled={weights.length === 0}
                accessibilityState={{ disabled: weights.length === 0 }}
              >
                <Icon name="Check" size={17} color="#000000" />
                <Text style={styles.saveText}>{t("promptFeed.save")}</Text>
              </Pressable>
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

  body: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 40, alignItems: "center" },
  wandWrap: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", textAlign: "center" },
  subtitle: {
    color: "#A1A1AA",
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 22,
  },

  composer: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 20,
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
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  // Rows butt up; a top rule closes the list above the first one.
  minimalSuggestions: { gap: 0, borderTopWidth: 1, borderTopColor: MINIMAL_HAIRLINE },
  suggestionText: { color: "#D4D4D8", fontSize: 13, flex: 1, lineHeight: 18 },
  skip: { marginTop: 24, paddingVertical: 8 },
  skipText: { color: "rgba(255,255,255,0.4)", fontSize: 12 },

  analysing: { alignItems: "center", paddingTop: 40, gap: 24 },
  orbitWrap: { width: 176, height: 176, alignItems: "center", justifyContent: "center" },
  orbitRing: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  orbitLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  orbitNode: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  orbitCore: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  analysingText: { color: "rgba(255,255,255,0.6)", fontSize: 13.5 },

  tune: { width: "100%", alignItems: "center" },
  loadFailed: { alignItems: "center", gap: 14, marginTop: 8 },
  loadFailedText: { color: "#A1A1AA", fontSize: 13.5, lineHeight: 20, textAlign: "center" },
  retryBtn: {
    height: 40,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  sliders: { width: "100%", gap: 14, marginTop: 4 },
  sliderRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  sliderIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  sliderLabel: { color: "#FFFFFF", fontSize: 13, width: 76 },
  slider: { flex: 1, height: 32 },
  sliderValue: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11.5,
    width: 38,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },

  saveBtn: {
    marginTop: 26,
    width: "100%",
    height: 48,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  saveBtnDisabled: { opacity: 0.35 },
  saveText: { color: "#000000", fontSize: 15, fontWeight: "700" },
});
