/**
 * First-run setup: a welcome, then language, theme and who is using the app.
 *
 * Replaces the old three-slide story. It runs straight after the logo
 * animation for anyone who has not been through the auth screens on this
 * device, and every choice applies the moment it is tapped: picking a language
 * re-renders this screen in it, picking a theme repaints the whole app, so the
 * screen itself is the preview. Then it hands over to sign-in. Someone who
 * already has an account goes from the welcome straight to sign-in.
 *
 * The audience step (Kids / Everyone / Mature 18+) needs an account to save
 * to, and there is none yet; see libs/onboarding-choices for how it reaches
 * the account later and why Kids Mode locks the device straight away.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BackHandler,
  DevSettings,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  Pressable,
  TouchableOpacity,
  View,
  ScrollView,
} from "react-native";
import Animated, { FadeInRight, FadeOutLeft } from "react-native-reanimated";
import PageSafeArea from "../../components/common/PageSafeArea";
import { useSceneVeil } from "../../components/theme/SceneVeil";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { StackNavigationProp } from "@react-navigation/stack";
import { useTranslation } from "react-i18next";
import * as Updates from "expo-updates";
import { ScreenNames } from "../../navigation/ScreenNames";
import type { AuthStackParamList } from "../../navigation/types";
import { setHasSeenAuth, setHasSeenOnboarding } from "../../libs/auth.utils";
import { SUPPORTED_LANGUAGES, chooseLanguage, detectCountryLanguage, detectLanguage, hasChosenLanguage } from "../../i18n";
import { useAppTheme } from "../../context/ThemeContext";
import ThemePicker from "../../components/Settings/ThemePicker";
import KidsModePad from "../../components/Settings/KidsModePad";
import PrimaryButton from "../../components/ui/PrimaryButton";
import { SceneGlass, useOnScene } from "../../components/page/tileGlass";
import LoginShortsStack from "../../components/auth/LoginShortsStack";
import { MINIMAL_HAIRLINE, minimalPage } from "../../theme/minimal";
import Icon from "../../components/ui/Icon";
import { MATURE_CONTENT_ENABLED } from "../../config/storefront";
import { setKidsModeLocked } from "../../libs/kids-mode-lock";
import {
  type OnboardingAudience,
  clearPendingKidsPin,
  getSavedSetupStep,
  markSetupAnswered,
  saveSetupStep,
  setPendingKidsPin,
  setPendingMature,
} from "../../libs/onboarding-choices";
import { toastError } from "../../libs/toast";
import { steadyHeight } from "../../libs/steady-height";
import { applyOtaUpdateDuringSetup, checkForOtaUpdate } from "../../libs/otaUpdates";

type Nav = StackNavigationProp<AuthStackParamList, typeof ScreenNames.Onboarding>;

const STEPS = 3;
const PAD = 20;

const INK = "#FFFFFF";
const MUTED = "rgba(255,255,255,0.66)";
const LINE = "rgba(255,255,255,0.14)";
const FIELD = "rgba(255,255,255,0.06)";

const OnboardingScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<Nav>();
  const { skin, colors, isLight } = useAppTheme();
  // The veil keeps white text readable on a canvas; on a light page it only greys the white.
  useSceneVeil(useIsFocused() && !!skin && !isLight);
  // Null until the saved step is read, so a resumed setup never flashes the welcome.
  const [welcome, setWelcome] = useState<boolean | null>(null);
  const [step, setStep] = useState(0);
  const [needsReload, setNeedsReload] = useState(false);
  const [audience, setAudience] = useState<OnboardingAudience>("everyone");
  const [padOpen, setPadOpen] = useState(false);

  // Back on the step after the language when a right-to-left switch restarted the app.
  useEffect(() => {
    void getSavedSetupStep().then((saved) => {
      const resumed = saved > 0 && saved < STEPS;
      if (resumed) setStep(saved);
      setWelcome(!resumed);
    });
  }, []);

  // A fresh install runs the code its store build was made from. Fetch the
  // current code while the person picks a language and a theme, and restart
  // into it between steps, so sign-in is never the old one.
  useEffect(() => {
    void checkForOtaUpdate();
  }, []);

  const goToStep = useCallback(async (to: number) => {
    setStep(to);
    await saveSetupStep(to);
    void applyOtaUpdateDuringSetup();
  }, []);

  const finish = useCallback(async () => {
    await Promise.all([setHasSeenOnboarding(), setHasSeenAuth(), saveSetupStep(null)]);
    // Restarts straight into sign-in: setup is marked as seen above.
    if (await applyOtaUpdateDuringSetup(2500)) return;
    navigation.replace(ScreenNames.SignIn);
  }, [navigation]);

  const saveAudience = useCallback(
    async (choice: OnboardingAudience) => {
      if (choice !== "kids") await clearPendingKidsPin();
      await setPendingMature(choice === "mature");
      await markSetupAnswered();
      await finish();
    },
    [finish],
  );

  const next = useCallback(async () => {
    if (step === 0 && needsReload) {
      // React Native reads the layout direction only at launch.
      await saveSetupStep(1);
      Updates.reloadAsync().catch(() => DevSettings.reload());
      return;
    }
    if (step < STEPS - 1) {
      void goToStep(step + 1);
      return;
    }
    if (audience === "kids") {
      setPadOpen(true);
      return;
    }
    await saveAudience(audience);
  }, [step, needsReload, audience, saveAudience, goToStep]);

  const skip = useCallback(async () => {
    if (step < STEPS - 1) {
      void goToStep(step + 1);
      return;
    }
    await saveAudience("everyone");
  }, [step, saveAudience, goToStep]);

  const back = useCallback(() => {
    if (step === 0) {
      setWelcome(true);
      return;
    }
    setStep(step - 1);
    void saveSetupStep(step - 1);
  }, [step]);

  // The phone's own back button walks the steps too, and leaves only from the welcome.
  useEffect(() => {
    if (welcome !== false) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => sub.remove();
  }, [welcome, back]);

  const onPickLanguage = useCallback(
    async (code: string) => {
      if (code === i18n.language) return;
      const result = await chooseLanguage(code);
      if (!result.ok) {
        toastError(t("settings.languageLoadFailed"));
        return;
      }
      setNeedsReload(result.needsReload);
    },
    [i18n.language, t],
  );

  // A phone left in English in a country with one main language starts on that
  // language, so the reader only confirms it (or taps their phone's language,
  // listed right under it). Only before any language was ever picked, so going
  // Back to this step never undoes a choice.
  useEffect(() => {
    const country = detectCountryLanguage();
    if (!country) return;
    let live = true;
    void hasChosenLanguage().then((chosen) => {
      if (live && !chosen) void onPickLanguage(country);
    });
    return () => { live = false; };
    // Once per setup screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cta =
    step < STEPS - 1
      ? t("onboarding.setup.continue")
      : audience === "kids"
        ? t("onboarding.setup.audience.setPin")
        : audience === "mature"
          ? t("onboarding.setup.audience.confirmAdult")
          : t("onboarding.setup.continue");

  if (welcome !== false) {
    return (
      <View style={[styles.root, { backgroundColor: skin ? undefined : colors.background }]}>
        <PageSafeArea style={styles.safe}>
          {welcome ? <WelcomeStep onStart={() => setWelcome(false)} onSignIn={() => void finish()} /> : null}
        </PageSafeArea>
      </View>
    );
  }

  return (
    // The page colour is authored dark and System Light turns it white; left
    // unpainted, Android showed black behind dark System Light text.
    <View style={[styles.root, { backgroundColor: skin ? undefined : colors.background }]}>
      {/* A canvas theme's live backdrop shows through this screen (the auth
          stack leaves it see-through). */}
      <PageSafeArea style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={back}
            accessibilityRole="button"
            accessibilityLabel={t("onboarding.setup.back")}
            hitSlop={12}
            style={styles.headerButton}
          >
            <Icon name="ChevronLeft" size={24} color={INK} />
          </TouchableOpacity>
          <View
            style={styles.progress}
            accessible
            accessibilityLabel={t("onboarding.setup.stepOf", { current: step + 1, total: STEPS })}
          >
            {Array.from({ length: STEPS }, (_, i) => (
              <View key={i} style={[styles.progressBar, { backgroundColor: i <= step ? INK : LINE }]} />
            ))}
          </View>
          <TouchableOpacity onPress={skip} accessibilityRole="button" hitSlop={12} style={styles.headerButton}>
            <Text style={styles.skip}>{t("onboarding.setup.skip")}</Text>
          </TouchableOpacity>
        </View>

        <Animated.View key={step} entering={FadeInRight.duration(220)} exiting={FadeOutLeft.duration(140)} style={styles.body}>
          {step === 0 ? (
            <LanguageStep current={i18n.language} onPick={onPickLanguage} />
          ) : step === 1 ? (
            <ThemeStep />
          ) : (
            <AudienceStep value={audience} onChange={setAudience} />
          )}
        </Animated.View>

        <View style={styles.footer}>
          <PrimaryButton large title={cta} onPress={() => void next()} />
        </View>
      </PageSafeArea>

      <KidsModePad
        visible={padOpen}
        onClose={() => setPadOpen(false)}
        mode="enable"
        onSubmit={async (pin) => {
          await setPendingKidsPin(pin);
          await setKidsModeLocked(true);
          setPadOpen(false);
          await saveAudience("kids");
        }}
      />
    </View>
  );
};

const StepTitle: React.FC<{ title: string; subtitle: string }> = ({ title, subtitle }) => (
  <View style={styles.titles}>
    <Text style={styles.title} accessibilityRole="header">{title}</Text>
    <Text style={styles.subtitle}>{subtitle}</Text>
  </View>
);

// ── Welcome ────────────────────────────────────────────────────────────────

/** The same wall of clips and headline sign-in opens on, with a hello under it. */
const WelcomeStep: React.FC<{ onStart: () => void; onSignIn: () => void }> = ({ onStart, onSignIn }) => {
  const { t } = useTranslation();
  // A link opens its page on top of this one: the clips rest while it is covered.
  const isFocused = useIsFocused();
  const [height, setHeight] = useState<number>();
  const [formHeight, setFormHeight] = useState(190);
  return (
    <View style={styles.welcome} onLayout={(e) => setHeight(steadyHeight(e.nativeEvent.layout.height))}>
      <LoginShortsStack active={isFocused} viewportHeight={height} reservedHeight={formHeight} />
      <View style={styles.welcomeForm} onLayout={(e) => setFormHeight(steadyHeight(e.nativeEvent.layout.height))}>
        <Text style={styles.welcomeBody}>{t("onboarding.setup.welcome.body")}</Text>
        <PrimaryButton large title={t("onboarding.setup.welcome.start")} onPress={onStart} />
        <TouchableOpacity onPress={onSignIn} accessibilityRole="button" style={styles.welcomeSignIn}>
          <Text style={styles.welcomeSignInText}>{t("onboarding.setup.welcome.signIn")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

// ── Language ───────────────────────────────────────────────────────────────

const LanguageStep: React.FC<{ current: string; onPick: (code: string) => void }> = ({ current, onPick }) => {
  const { t } = useTranslation();
  const onScene = useOnScene();
  const [query, setQuery] = useState("");
  const phone = useMemo(() => {
    const code = detectLanguage();
    return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0];
  }, []);
  // The country's main language, when setup starts on it instead of the phone's.
  const country = useMemo(() => {
    const code = detectCountryLanguage();
    return code ? SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? null : null;
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const top = country ? [country, phone] : [phone];
    const all = SUPPORTED_LANGUAGES.filter((l) => !top.includes(l)).sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return [...top, ...all];
    return SUPPORTED_LANGUAGES.filter(
      (l) => l.name.toLowerCase().includes(q) || l.nativeName.toLowerCase().includes(q) || l.code.toLowerCase().includes(q),
    );
  }, [query, phone, country]);

  return (
    <View style={{ flex: 1 }}>
      <StepTitle
        title={t("onboarding.setup.language.title")}
        subtitle={t(country && current === country.code ? "onboarding.setup.language.subtitleCountry" : "onboarding.setup.language.subtitle")}
      />
      <View style={[styles.search, onScene && styles.searchGlass]}>
        <SceneGlass radius={14} />
        <Icon name="Search" size={18} color={MUTED} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("settings.searchLanguages")}
          placeholderTextColor={MUTED}
          style={styles.searchInput}
          autoCorrect={false}
          accessibilityLabel={t("settings.searchLanguages")}
        />
        {query ? (
          <TouchableOpacity onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch")} hitSlop={10}>
            <Icon name="X" size={16} color={MUTED} />
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={[styles.languages, onScene && styles.languagesGlass]}>
        <SceneGlass radius={16} />
        <FlatList
          style={{ flex: 1 }}
          data={rows}
          keyExtractor={(l) => l.code}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 12 }}
          ListEmptyComponent={<Text style={[styles.subtitle, { textAlign: "center", marginTop: 24 }]}>{t("settings.noLanguagesFound")}</Text>}
          renderItem={({ item, index }) => {
            const active = item.code === current;
            const fromCountry = !query && item === country;
            const fromPhone = !query && item === phone;
            return (
              <Pressable
                onPress={() => onPick(item.code)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active, checked: active }}
                accessibilityLabel={item.nativeName}
                style={({ pressed }) => [styles.languageRow, onScene && styles.languageRowGlass, index > 0 && styles.languageLine, { opacity: pressed ? 0.7 : 1 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.languageName}>{item.nativeName}</Text>
                  {(fromCountry || fromPhone || item.name !== item.nativeName) && <Text style={styles.languageMeta}>
                    {fromCountry
                      ? t("onboarding.setup.language.fromCountry")
                      : fromPhone
                        ? t("onboarding.setup.language.fromPhone")
                        : item.name}
                  </Text>}
                </View>
                <View style={{ opacity: active ? 1 : 0 }}>
                  <Icon name="Check" size={20} color={INK} />
                </View>
              </Pressable>
            );
          }}
        />
      </View>
    </View>
  );
};

// ── Theme ──────────────────────────────────────────────────────────────────

const ThemeStep: React.FC = () => {
  const { t } = useTranslation();
  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
      <StepTitle title={t("onboarding.setup.theme.title")} subtitle={t("onboarding.setup.theme.subtitle")} />
      <ThemePicker />
    </ScrollView>
  );
};

// ── Audience ───────────────────────────────────────────────────────────────

const AUDIENCE_ICONS: Record<OnboardingAudience, string> = {
  kids: "Baby",
  everyone: "Users",
  mature: "ShieldCheck",
};

const AudienceStep: React.FC<{ value: OnboardingAudience; onChange: (v: OnboardingAudience) => void }> = ({ value, onChange }) => {
  const { t } = useTranslation();
  // The App Store build never serves a mature post, so it never offers them.
  const options: OnboardingAudience[] = MATURE_CONTENT_ENABLED ? ["kids", "everyone", "mature"] : ["kids", "everyone"];
  return (
    <View style={{ flex: 1 }}>
      <StepTitle title={t("onboarding.setup.audience.title")} subtitle={t("onboarding.setup.audience.subtitle")} />
      <View style={{ gap: 12 }}>
        {options.map((option) => {
          const active = option === value;
          return (
            <OptionFrame
              key={option}
              active={active}
              onPress={() => onChange(option)}
              label={t(`onboarding.setup.audience.${option}.title`)}
              tall
            >
              <View style={styles.audienceRow}>
                <View style={styles.audienceIcon}>
                  <Icon name={AUDIENCE_ICONS[option] as any} size={24} color={INK} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={styles.audienceTitle}>{t(`onboarding.setup.audience.${option}.title`)}</Text>
                    {option === "everyone" ? (
                      <View style={styles.tag}>
                        <Text style={styles.tagText}>{t("onboarding.setup.audience.recommended")}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.audienceBody}>{t(`onboarding.setup.audience.${option}.body`)}</Text>
                </View>
                <View style={[styles.radio, { borderColor: active ? INK : LINE }]}>
                  <View style={[styles.radioDot, { opacity: active ? 1 : 0 }]} />
                </View>
              </View>
            </OptionFrame>
          );
        })}
      </View>
    </View>
  );
};

/**
 * One choosable row. The picked one wears the theme's own button chrome (the
 * same colours as the Continue button), the rest a faint glass, so the
 * selection reads in every theme without a new colour.
 *
 * Every row keeps the same style keys and children whether picked or not;
 * only colour values change. Adding or dropping a layer or a border on tap
 * left the picked card blank on Android.
 */
const OptionFrame: React.FC<{
  active: boolean;
  onPress: () => void;
  label: string;
  tall?: boolean;
  children: React.ReactNode;
}> = ({ active, onPress, label, tall, children }) => {
  const { skin, isMinimal, isLight } = useAppTheme();
  const picked = isMinimal
    ? { backgroundColor: minimalPage(isLight), borderColor: MINIMAL_HAIRLINE }
    : skin
      ? { backgroundColor: skin.centre.backgroundColor, borderColor: skin.centre.borderColor }
      : { backgroundColor: "rgba(255,255,255,0.14)", borderColor: "rgba(255,255,255,0.30)" };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active, checked: active }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.option,
        tall && styles.optionTall,
        {
          backgroundColor: active ? picked.backgroundColor : FIELD,
          borderColor: active ? picked.borderColor : LINE,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      {children}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, paddingHorizontal: PAD },
  header: { height: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerButton: { minWidth: 44, height: 44, alignItems: "center", justifyContent: "center" },
  progress: { flexDirection: "row", gap: 6 },
  progressBar: { width: 28, height: 4, borderRadius: 2 },
  skip: { color: MUTED, fontSize: 15, fontWeight: "600" },
  body: { flex: 1 },
  // The clips count on 24 at each side; the page already gives 20.
  welcome: { flex: 1, paddingHorizontal: 24 - PAD, justifyContent: "space-between" },
  welcomeForm: { paddingTop: 12, paddingBottom: 8 },
  welcomeBody: { color: MUTED, fontSize: 16, lineHeight: 23, textAlign: "center", marginBottom: 20 },
  welcomeSignIn: { minHeight: 48, marginTop: 6, alignItems: "center", justifyContent: "center" },
  welcomeSignInText: { color: INK, fontSize: 15, fontWeight: "600" },
  titles: { gap: 6, marginTop: 8, marginBottom: 18 },
  title: { color: INK, fontSize: 30, lineHeight: 36, fontWeight: "700" },
  subtitle: { color: MUTED, fontSize: 15, lineHeight: 21 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: FIELD,
    marginBottom: 12,
  },
  searchInput: { flex: 1, color: INK, fontSize: 15, paddingVertical: 0 },
  option: { borderRadius: 16, borderWidth: 1, minHeight: 56, justifyContent: "center", paddingHorizontal: 16 },
  optionTall: { paddingVertical: 16 },
  searchGlass: { backgroundColor: "transparent", borderColor: "transparent" },
  // One pane for the whole list over a painted scene, plain lines on the open page.
  languages: { flex: 1 },
  languagesGlass: { borderRadius: 16, overflow: "hidden", marginBottom: 12 },
  languageRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8 },
  languageRowGlass: { paddingHorizontal: 16 },
  languageLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LINE },
  // "left" is the start edge, so a right-to-left layout flips it; without it
  // Arabic and Hebrew names sat right-aligned in a left-aligned list.
  languageName: { color: INK, fontSize: 16, fontWeight: "600", textAlign: "left" },
  languageMeta: { color: MUTED, fontSize: 12, marginTop: 2, textAlign: "left" },
  audienceRow: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  audienceIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  audienceTitle: { color: INK, fontSize: 18, fontWeight: "700" },
  audienceBody: { color: MUTED, fontSize: 14, lineHeight: 20 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.16)" },
  tagText: { color: INK, fontSize: 11, fontWeight: "700" },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    marginTop: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: INK },
  footer: { paddingTop: 12, paddingBottom: 8 },
});

export default OnboardingScreen;
