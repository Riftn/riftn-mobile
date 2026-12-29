/**
 * Welcome flow — the last part of signing up, matching web's
 * (dehubweb components/app/login/LoginProfileStep.tsx).
 *
 * One question per screen: date of birth and look, name, @username, photo,
 * interests, people to follow, then the finished card. The profile card at the
 * top fills in live as each answer is given.
 *
 * The profile (name, @, photo) is written in ONE request when the photo step
 * is left, as before. Interests and follows come after, against a real
 * account. `completeUsername` — which lets the app open — only runs on the
 * last screen, so the flow stays up until "Enter Riftn".
 */
import StatusNote from "../../components/ui/StatusNote";
import { currentHold } from "../../services/usernameHold";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  BackHandler,
  TouchableOpacity,
  StyleSheet,
  type TextStyle,
} from "react-native";
import Animated, { FadeInLeft, FadeInRight, ZoomIn } from "react-native-reanimated";
import DateTimePicker from "@react-native-community/datetimepicker";
import SmartImage from "../../components/common/SmartImage";
import Icon from "../../components/ui/Icon";
import PageContentSkeleton from "../../components/common/PageContentSkeleton";
import PageSafeArea from "../../components/common/PageSafeArea";
import { useSceneText } from "../../theme/sceneText";
import { SCENE_SHADE, useSceneVeil } from "../../components/theme/SceneVeil";
import { CardFrost, useCardFrost, type FrostPlacer } from "../../components/theme/CardFrost";
import { useKitColors } from "../../components/page/PageKit";
import { OnPaneContext } from "../../components/page/openPage";
import { useFocusEffect, useIsFocused, CommonActions } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useAuthState, useAuthActions } from "../../context/AuthContext";
import { useAppTheme } from "../../context/ThemeContext";
import { AuthService } from "../../services/auth.service";
import { getSignInDisplayName } from "../../services/auth/supabaseAuth.service";
import { followUser, getRankedSuggestions, unfollowUser, type SuggestedAccount } from "../../services/user.service";

import { toastError } from "../../libs";
import { ADULT_AGE, ageOn, BIRTH_DATE_PREF, birthToIso } from "../../libs/birth-date";
import { setAuthUser } from "../../libs/auth.utils";
import { User } from "../../context/AuthContext";
import { ScreenNames } from "../../navigation/ScreenNames";
import { createLogger } from "../../libs/logger";
import { useUsernameAvailability } from "../../hooks/useUsernameAvailability";
import { isReservedUsername } from "../../libs/reserved-usernames";
import { getAvatarUrl } from "../../libs/misc";
import { formatCompactNumber } from "../../libs/numbers.util";
import {
  openCroppedImagePicker,
  resizeAndCompress,
  createRNImageFile,
  AVATAR_UPLOAD_SIDE,
} from "../../libs/assets.util";
import { runWithPermissions } from "../../libs/permissions.util";
import { markAvatarPromptSignupSession } from "../../libs/avatar-prompt";
import { FEED_INTERESTS_PREF, INTEREST_TOPICS, saveAccountPrefs, setFeedInterests, topicCover } from "../../libs/feed-interests";
import LanguageSelectModal from "../../components/Settings/LanguageSelectModal";
import ThemePicker from "../../components/Settings/ThemePicker";
import PrimaryButton from "../../components/ui/PrimaryButton";
import { SUPPORTED_LANGUAGES } from "../../i18n";
import { hasAnsweredSetup } from "../../libs/onboarding-choices";
import { useKeyboardOffset } from "../../hooks/useKeyboardLayout";
import { isLightToneOn } from "../../libs/jsx/tone";

import { formatCount } from '../../libs/format-count';
import { avatarRadius } from "../../libs/avatar-shape";
import { personName } from "../../libs/person-name";
const log = createLogger("SetProfileScreen");

type Step = "about" | "name" | "username" | "photo" | "interests" | "people" | "done";
const STEPS: Step[] = ["about", "name", "username", "photo", "interests", "people", "done"];
/** Past this step the card falls back to the @username for the name. */
const NAME_STEP_INDEX = STEPS.indexOf("name");
const MIN_INTERESTS = 3;
const PEOPLE_LIMIT = 8;
/** Store rules: nobody under 13 holds an account. Under 18 starts with mature content off. */
const MIN_AGE = 13;
const PAD = 20;


interface SetProfileScreenProps {
  navigation: any;
}

const SetProfileScreen: React.FC<SetProfileScreenProps> = ({ navigation }) => {
  const { provisionalUser, needsUsername } = useAuthState();
  const { completeUsername, signOut } = useAuthActions();
  const { t, i18n } = useTranslation();
  const { colors, isLight: themeIsLight, skin } = useAppTheme();
  // A canvas theme's live backdrop shows through, turned down so text stays readable.
  useSceneVeil(useIsFocused() && !!skin && !themeIsLight);
  // System Light keeps the dark palette and flips greys on the way out, so
  // this screen picks dark values there and lets that pass turn them.
  const isLight = themeIsLight && !isLightToneOn();
  const ink = colors.foreground;
  // Words that stand straight on the scenery: white with a soft shade, or they sink into it.
  const onScene = useSceneText();
  const muted = onScene ? "rgba(255,255,255,0.8)" : colors.mutedForeground;
  const line = isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.14)";
  const field = isLight ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.06)";
  // The screen sits under the root SafeAreaView, so the keyboard offset is its
  // top inset on both platforms.
  const keyboardOffset = useKeyboardOffset();

  const [step, setStepRaw] = useState<Step>("about");
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const stepRef = useRef(step);
  stepRef.current = step;
  const setStep = useCallback((to: Step) => {
    setDir(STEPS.indexOf(to) >= STEPS.indexOf(stepRef.current) ? "fwd" : "back");
    setStepRaw(to);
  }, []);
  const stepIndex = STEPS.indexOf(step);
  // The setup before sign-in already asked for the language and the look.
  const [askSetup] = useState(() => !hasAnsweredSetup());
  // Set once the profile is written. From then on Back stops at interests and
  // signing out is no longer offered here.
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [birth, setBirth] = useState<Date | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const age = birth ? ageOn(birth) : null;

  const [username, setUsername] = useSurfaceDraft("screens/auth/SetProfileScreen.tsx:username", "");
  // Came in through "Reserve now" on a free profile link: start with that name.
  useEffect(() => {
    const hold = currentHold();
    if (hold && !username) setUsername(hold.username);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [displayName, setDisplayName] = useSurfaceDraft("screens/auth/SetProfileScreen.tsx:displayName", "");
  const typedName = username.trim();
  const { checking, available, failed: checkFailed, retry: recheckUsername, markTaken } = useUsernameAvailability(
    typedName.length >= 3 && typedName.length <= 30 ? typedName : "",
  );
  const [submitting, setSubmitting] = useState(false);
  // Local file URI of a picked avatar, uploaded with the profile.
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const currentLanguage =
    SUPPORTED_LANGUAGES.find((l) => l.code === i18n.language) ??
    SUPPORTED_LANGUAGES.find((l) => l.code === "en");

  const [interests, setInterests] = useState<string[]>([]);
  const [people, setPeople] = useState<SuggestedAccount[] | null>(null);
  const [followed, setFollowed] = useState<Set<string>>(() => new Set());
  const myAddress = ((provisionalUser as any)?.walletAddress || (provisionalUser as any)?.address || "") as string;

  const isMountedRef = useRef(true);
  const hasNavigatedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  // Start from the name Apple or Google already gave us. Never overwrites
  // anything typed, and the field stays optional when there is none.
  useEffect(() => {
    void getSignInDisplayName().then((name) => {
      if (name && isMountedRef.current) setDisplayName((current) => current || name);
    });
  }, []);

  const navigateToApp = useCallback(() => {
    if (!isMountedRef.current || hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;
    log.info("Navigating to App");
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: ScreenNames.App }],
      })
    );
  }, [navigation]);

  const back = useCallback(() => {
    setError(null);
    const floor = saved ? STEPS.indexOf("interests") : 0;
    const i = STEPS.indexOf(stepRef.current);
    if (i > floor && stepRef.current !== "done") setStep(STEPS[i - 1]);
  }, [saved, setStep]);

  // Hardware back walks the steps; it never leaves the flow.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        back();
        return true;
      });
      return () => subscription.remove();
    }, [back])
  );

  useEffect(() => {
    if (needsUsername) navigation.setOptions({ gestureEnabled: false });
  }, [needsUsername, navigation]);

  // Navigate to App when profile is complete (needsUsername becomes false)
  useEffect(() => {
    if (!needsUsername && !submitting && !hasNavigatedRef.current) {
      log.info("Profile complete, navigating to App");
      navigateToApp();
    }
  }, [needsUsername, submitting, navigateToApp]);

  // Handle edge case: arrived here without provisional user
  useEffect(() => {
    if (!provisionalUser && !needsUsername && !hasNavigatedRef.current) {
      log.warn("No provisional user, redirecting to SignIn");
      hasNavigatedRef.current = true;
      navigation.reset({
        index: 0,
        routes: [{ name: ScreenNames.SignIn }],
      });
    }
  }, [provisionalUser, needsUsername, navigation]);

  const handleUsernameChange = (text: string) => {
    const sanitized = text.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase();
    setUsername(sanitized);
  };

  // Same pipeline as EditProfileScreen's avatar picker (crop square, then
  // downscale to 512 before upload).
  const handlePickAvatar = useCallback(async () => {
    try {
      setProcessingAvatar(true);
      await runWithPermissions(["photos"], async () => {
        const picked = await openCroppedImagePicker({
          width: AVATAR_UPLOAD_SIDE,
          height: AVATAR_UPLOAD_SIDE,
          circle: true,
          quality: 0.9,
          forceJpg: true,
        });
        if (!picked) return;
        const manip = await resizeAndCompress(picked, {
          width: AVATAR_UPLOAD_SIDE,
          height: AVATAR_UPLOAD_SIDE,
          compress: 0.9,
          format: "jpeg",
        });
        if (isMountedRef.current) setLocalAvatar(manip);
      });
    } catch (e) {
      log.warn("Avatar pick failed", e);
      toastError(e, t("setProfile.imageFailed"));
    } finally {
      if (isMountedRef.current) setProcessingAvatar(false);
    }
  }, []);

  const isUsernameValid = username.length >= 3 && username.length <= 30;
  const trimmedDisplayName = displayName.trim();
  const isDisplayNameValid =
    trimmedDisplayName.length === 0 || (trimmedDisplayName.length >= 2 && trimmedDisplayName.length <= 50);

  /** Writes the profile. Runs when the photo step is left, with or without a photo. */
  const saveProfile = async (): Promise<boolean> => {
    if (isReservedUsername(username)) {
      setError(t("setProfile.usernameReserved"));
      setStep("username");
      return false;
    }
    setSubmitting(true);
    const finalDisplayName = trimmedDisplayName || username.trim();
    try {
      const payload: Record<string, any> = {
        username: username.trim(),
        displayName: finalDisplayName,
      };
      if (age !== null && age < ADULT_AGE) payload.showMatureContent = false;
      if (localAvatar) {
        // Both keys, matching EditProfileScreen — the backend reads one of the
        // two depending on the route that handles the multipart body.
        const avatarFile = createRNImageFile(localAvatar, "avatar");
        payload.avatar = avatarFile;
        payload.avatarImg = avatarFile;
      }
      await AuthService.updateProfile(payload);
      // This open already offered a photo step; the reminder waits for the next.
      markAvatarPromptSignupSession();
      // Private to the account (wallet-scoped preferences), never on the profile.
      if (birth && myAddress) {
        saveAccountPrefs(myAddress, { [BIRTH_DATE_PREF]: birthToIso(birth) }).catch((e) => log.warn("birth date save failed", e));
      }
      setSaved(true);
      // Fetched now so the people step opens full.
      getRankedSuggestions("active", null, PEOPLE_LIMIT)
        .then((page) => { if (isMountedRef.current) setPeople(page.items); })
        .catch(() => { if (isMountedRef.current) setPeople([]); });
      return true;
    } catch (e: any) {
      toastError(e, t("setProfile.profileFailed"));
      const msg = String(e?.message || "").toLowerCase();
      if (msg.includes("taken") || msg.includes("exists")) {
        markTaken();
        setStep("username");
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const toggleFollow = (address: string) => {
    if (!myAddress) return;
    const following = followed.has(address);
    const flip = (on: boolean) => setFollowed((prev) => {
      const nextSet = new Set(prev);
      if (on) nextSet.add(address); else nextSet.delete(address);
      return nextSet;
    });
    flip(!following);
    (following ? unfollowUser(myAddress, address) : followUser(myAddress, address)).catch(() => {
      // Put the button back so it never claims a follow that failed.
      flip(following);
      toastError(null, t("welcome.followFailed", "Could not follow. Try again."));
    });
  };

  const finish = async () => {
    const finalUser: User = {
      ...provisionalUser,
      username: username.trim(),
      displayName: trimmedDisplayName || username.trim(),
      ...(localAvatar ? { avatarImageUrl: localAvatar } : {}),
    } as User;
    // The profile is already saved. A phone that can't write its own copy now
    // fetches it again at the next start, so it must not hold the door shut.
    await setAuthUser(finalUser).catch((e) => log.warn("profile copy not saved", e));
    // Sets needsUsername to false, which opens the app via the effect above.
    completeUsername(finalUser);
  };

  const next = async () => {
    setError(null);
    if (step === "about") {
      if (age === null) {
        setError(t("welcome.about.invalid", "Enter your full date of birth."));
        return;
      }
      if (age < MIN_AGE) {
        setError(t("welcome.about.tooYoung", { defaultValue: "You need to be {{age}} or older to use Riftn.", age: MIN_AGE }));
        return;
      }
      setStep("name");
    } else if (step === "name") {
      if (!isDisplayNameValid) return;
      setStep("username");
    } else if (step === "username") {
      setStep("photo");
    } else if (step === "photo") {
      if (saved || (await saveProfile())) setStep("interests");
    } else if (step === "interests") {
      const value = await setFeedInterests(interests);
      if (myAddress) saveAccountPrefs(myAddress, { [FEED_INTERESTS_PREF]: value }).catch((e) => log.warn("interests save failed", e));
      setStep("people");
    } else if (step === "people") {
      setStep("done");
    } else {
      await finish();
    }
  };

  const signOutHere = async () => {
    try {
      log.info("User cancelled, signing out");
      await signOut();
      if (isMountedRef.current) {
        navigation.reset({ index: 0, routes: [{ name: ScreenNames.SignIn }] });
      }
    } catch (e) {
      log.warn("Sign out error", e);
    }
  };

  const canContinue =
    step === "about" ? !!birth
    : step === "name" ? isDisplayNameValid
    : step === "username" ? isUsernameValid && available === true && !checking
    : step === "interests" ? interests.length >= MIN_INTERESTS
    : !submitting && !processingAvatar;

  const name = trimmedDisplayName || (NAME_STEP_INDEX < stepIndex ? username : "");
  const title: Record<Step, string> = {
    about: askSetup ? t("welcome.about.title", "Welcome to Riftn") : t("welcome.about.birthdayTitle", "When is your birthday?"),
    name: t("welcome.name.title", "Your name"),
    username: t("welcome.username.title", "Your @username"),
    photo: t("welcome.photo.title", "Your photo"),
    interests: t("welcome.interests.title", "Your interests"),
    people: t("welcome.people.title", "Your people"),
    done: t("welcome.done.title", { defaultValue: "Looking good, {{name}}", name: name || username }),
  };
  // Only what the step itself can't show: the birthday is private, the name isn't for ever.
  const subtitle = step === "about"
    ? askSetup ? t("welcome.about.private", "Your birthday stays private.") : t("welcome.about.birthdaySub", "It stays private and never shows on your profile.")
    : step === "username" ? t("welcome.username.later", "You can change it later.")
    : null;
  const cta =
    step === "done" ? t("welcome.enter", "Enter Riftn")
    : step === "photo" && !localAvatar && !saved ? t("welcome.skipPhoto", "Skip for now")
    : step === "interests" && interests.length < MIN_INTERESTS
      ? t("welcome.pickMore", { defaultValue: "Pick {{count}} more", count: MIN_INTERESTS - interests.length })
    : t("loginModal.continue");

  const s = makeStyles(ink, muted, line, field, onScene);
  const Entering = dir === "fwd" ? FadeInRight : FadeInLeft;

  const card = (
    <WelcomeCard
      name={name}
      username={username}
      avatar={localAvatar}
      interests={stepIndex >= STEPS.indexOf("interests") ? interests : []}
      following={followed.size}
      typing={step === "name" ? "name" : step === "username" ? "username" : null}
      preview={step !== "done"}
      ink={ink}
      muted={muted}
      line={line}
      field={field}
      isLight={isLight}
    />
  );

  const body = (
    <>
      {step === "about" && (
        <View style={{ gap: 22 }}>
          <View>
            <Text style={s.label}>{t("welcome.about.birthday", "Date of birth")}</Text>
            <TouchableOpacity
              onPress={() => setPickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t("welcome.about.birthday", "Date of birth")}
              style={s.field}
            >
              <Icon name="Calendar" size={20} color={muted} />
              <Text style={[s.fieldText, !birth && { color: muted, fontWeight: "500" }]}>
                {birth
                  ? birth.toLocaleDateString(i18n.language?.replace('_', '-') || undefined, { day: "numeric", month: "long", year: "numeric" })
                  : t("welcome.about.pick", "Pick your birthday")}
              </Text>
            </TouchableOpacity>
            {pickerOpen && (
              <DateTimePicker
                value={birth ?? new Date(2000, 0, 1)}
                mode="date"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                maximumDate={new Date()}
                minimumDate={new Date(1900, 0, 1)}
                themeVariant={themeIsLight ? "light" : "dark"}
                onChange={(e, d) => {
                  if (Platform.OS !== "ios") setPickerOpen(false);
                  if (e.type !== "dismissed" && d) setBirth(d);
                }}
              />
            )}
            {Platform.OS === "ios" && pickerOpen && (
              <TouchableOpacity onPress={() => { if (!birth) setBirth(new Date(2000, 0, 1)); setPickerOpen(false); }} style={{ alignSelf: "flex-end", padding: 8 }}>
                <Text style={{ color: ink, fontWeight: "600", fontSize: 15 }}>{t("common.done")}</Text>
              </TouchableOpacity>
            )}
          </View>
          {askSetup && (
            <View>
              <Text style={s.label}>{t("welcome.about.theme", "Your look")}</Text>
              <View style={{ marginHorizontal: PAD - 16 }}>
                <ThemePicker />
              </View>
            </View>
          )}
        </View>
      )}

      {step === "name" && (
        <View style={{ gap: 18 }}>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder={t("welcome.name.placeholder", "Your name")}
            placeholderTextColor={muted}
            autoCapitalize="words"
            autoCorrect={false}
            autoFocus
            maxLength={50}
            returnKeyType="next"
            onSubmitEditing={() => { if (canContinue) void next(); }}
            style={s.input}
          />
          {askSetup && (
            <View>
              <Text style={s.label}>{t("settings.language")}</Text>
              <TouchableOpacity
                onPress={() => setLanguageOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t("settings.language")}
                accessibilityValue={{ text: currentLanguage?.nativeName }}
                style={s.field}
              >
                <Icon name="Globe" size={20} color={muted} />
                <Text style={[s.fieldText, { fontWeight: "500" }]} numberOfLines={1}>
                  {currentLanguage?.nativeName ?? i18n.language}
                </Text>
                <Icon name="ChevronDown" size={18} color={muted} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {step === "username" && (
        <View>
          <View style={[s.inputRow, available === true && { borderColor: "rgba(52,211,153,0.7)" }, available === false && { borderColor: "rgba(239,68,68,0.6)" }]}>
            <Text style={[s.inputText, { color: muted }]}>@</Text>
            <TextInput
              value={username}
              onChangeText={handleUsernameChange}
              placeholder={t("setProfile.usernamePlaceholder")}
              placeholderTextColor={muted}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              maxLength={30}
              returnKeyType="next"
              onSubmitEditing={() => { if (canContinue) void next(); }}
              style={[s.inputText, { flex: 1, paddingVertical: 0 }]}
            />
            {checking ? <ActivityIndicator size="small" color={muted} />
              : available === true ? <Icon name="CircleCheck" size={20} color="#34d399" />
              : available === false ? <Icon name="CircleX" size={20} color="#ef4444" />
              : null}
          </View>
          <Text
            onPress={checkFailed ? recheckUsername : undefined}
            accessibilityRole={checkFailed ? "button" : undefined}
            style={[s.hint, available === true && { color: "#34d399" }, (available === false || checkFailed) && { color: "#ef4444" }]}
          >
            {available === true ? t("welcome.username.yours", { defaultValue: "@{{name}} is yours", name: username })
              : available === false ? t("setProfile.usernameTaken")
              : checkFailed ? `${t("common.somethingWentWrong")}. ${t("common.tryAgain")}`
              : t("setProfile.usernameHint")}
          </Text>
        </View>
      )}

      {step === "photo" && (
        <TouchableOpacity onPress={handlePickAvatar} disabled={processingAvatar || saved} style={[s.ghost, { opacity: saved ? 0.5 : 1 }]} accessibilityRole="button">
          {processingAvatar ? <ActivityIndicator size="small" color={ink} /> : <Icon name="Camera" size={18} color={ink} />}
          <Text style={s.ghostText}>{localAvatar ? t("welcome.photo.change", "Choose another") : t("welcome.photo.choose", "Choose a photo")}</Text>
        </TouchableOpacity>
      )}

      {step === "interests" && (
        <View style={s.chips}>
          {INTEREST_TOPICS.map((topic) => {
            const on = interests.includes(topic.id);
            return (
              <TouchableOpacity
                key={topic.id}
                onPress={() => setInterests((prev) => (prev.includes(topic.id) ? prev.filter((x) => x !== topic.id) : [...prev, topic.id]))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                {/* The fill sits on an inner view: theme skins repaint a button's own
                    neutral fill, and a picked chip has to stay solid ink. */}
                <View style={[s.chip, on && { backgroundColor: ink, borderColor: ink }]}>
                  {on && <Icon name="Check" size={14} color={colors.background} />}
                  <Text style={[s.chipText, on && { color: colors.background }]}>
                    {t(`welcome.topic.${topic.id}`, topic.id.charAt(0).toUpperCase() + topic.id.slice(1))}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {step === "people" && people?.length === 0 && <Text style={s.hint}>{t("welcome.people.none", "No suggestions right now")}</Text>}
      {step === "people" && people?.length !== 0 && (
        <View style={s.list}>
          {people === null && <PageContentSkeleton shape="rows" count={4} round style={{ padding: 12 }} />}
          {people?.map((person, i) => {
            const on = followed.has(person.address);
            const avatarPath = (person as any).avatarImageUrl || (person as any).avatarUrl;
            const label = personName(person);
            return (
              <View key={person.address} style={[s.row, i > 0 && s.rowLine]}>
                {avatarPath
                  ? <SmartImage source={{ uri: getAvatarUrl(avatarPath, 44) }} style={s.rowAvatar} />
                  : <View style={[s.rowAvatar, s.initial]}><Text style={{ color: ink, fontWeight: "700" }}>{label.slice(0, 1).toUpperCase()}</Text></View>}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: ink, fontSize: 14, fontWeight: "600" }}>{label}</Text>
                  <Text numberOfLines={1} style={{ color: muted, fontSize: 12 }}>
                    {person.username ? `@${person.username}` : ""}
                    {person.followers ? ` · ${t("welcome.people.followers", { defaultValue: "{{count}} followers", count: formatCompactNumber(person.followers) as any })}` : ""}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => toggleFollow(person.address)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <View style={[s.follow, on ? { borderWidth: 1, borderColor: line } : { backgroundColor: ink }]}>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: on ? muted : colors.background }}>
                      {on ? t("follow.following") : t("follow.follow")}
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}

      {error ? (
        <StatusNote tone="error" alert style={{ marginTop: 16 }}>{error}</StatusNote>
      ) : null}
    </>
  );

  const showBack = step !== "done" && stepIndex > (saved ? STEPS.indexOf("interests") : 0);

  return (
    <PageSafeArea style={{ backgroundColor: skin ? "transparent" : colors.background }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={keyboardOffset}
        style={{ flex: 1 }}
      >
        {step === "done" ? (
          <Animated.View entering={FadeInRight.duration(260)} style={{ flex: 1, justifyContent: "center", paddingHorizontal: PAD }}>
            {card}
            <Text style={[s.title, { textAlign: "center", marginTop: 24 }]}>{title.done}</Text>
            <PrimaryButton title={cta} onPress={() => void next()} className="mt-8" />
          </Animated.View>
        ) : (
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: PAD, paddingTop: 12 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          >
            {card}
            <View style={s.dots} accessible accessibilityLabel={t("onboarding.setup.stepOf", { current: stepIndex + 1, total: STEPS.length - 1 })}>
              {STEPS.slice(0, -1).map((k, i) => (
                <View key={k} style={[s.dot, i === stepIndex ? { width: 20, backgroundColor: ink } : { backgroundColor: i < stepIndex ? muted : line }]} />
              ))}
            </View>
            <Animated.View key={step} entering={Entering.duration(260)} style={{ flex: 1 }}>
              <Text style={[s.title, subtitle ? null : { marginBottom: 18 }]} accessibilityRole="header">{title[step]}</Text>
              {subtitle ? <Text style={s.sub}>{subtitle}</Text> : null}
              {body}
            </Animated.View>
            <View style={s.footer}>
              <View style={{ flexDirection: "row", gap: 12 }}>
                {showBack && (
                  <TouchableOpacity onPress={back} disabled={submitting} style={[s.ghost, { flex: 1 }]} accessibilityRole="button">
                    <Text style={s.ghostText}>{t("welcome.back", "Back")}</Text>
                  </TouchableOpacity>
                )}
                <View style={{ flex: 1 }}>
                  {submitting
                    ? <View style={[s.ghost, { borderWidth: 0 }]}><ActivityIndicator color={ink} /></View>
                    : <PrimaryButton title={cta} onPress={() => void next()} disabled={!canContinue} />}
                </View>
              </View>
              {!saved && (
                <TouchableOpacity onPress={() => void signOutHere()} disabled={submitting} style={{ alignSelf: "center", marginTop: 14, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Icon name="LogOut" size={16} color={muted} />
                  <Text style={{ color: muted, fontSize: 13 }}>{t("setProfile.cancelSignOut")}</Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <LanguageSelectModal visible={languageOpen} onClose={() => setLanguageOpen(false)} />
    </PageSafeArea>
  );
};

/**
 * The profile card that fills in as the flow is answered: name and @ while
 * typed, the photo, then the picked topics' artwork as the banner and the
 * follow count. Pieces pop in as they arrive.
 */
const WelcomeCard: React.FC<{
  name: string;
  username: string;
  avatar: string | null;
  interests: string[];
  following: number;
  typing: "name" | "username" | null;
  preview: boolean;
  ink: string;
  muted: string;
  line: string;
  field: string;
  isLight: boolean;
}> = ({ name, username, avatar, interests, following, typing, preview, ink, muted, line, field, isLight }) => {
  const { t } = useTranslation();
  // Over scenery the card is the same clear glass as every other pane.
  const kit = useKitColors();
  const pane = kit.flat ? undefined : kit.cardMaterial;
  const frosted = useCardFrost() && !!pane;
  const cardFrost = useRef<FrostPlacer>(null);
  const faceFrost = useRef<FrostPlacer>(null);
  const placeFrost = () => { cardFrost.current?.place(); faceFrost.current?.place(); };
  const covers = interests.slice(0, 4);
  const initial = (name || username || "?").slice(0, 1).toUpperCase();
  const caret = <View style={{ width: 2, height: 18, backgroundColor: ink, marginLeft: 2 }} />;
  return (
    <View onLayout={frosted ? placeFrost : undefined} style={[cardStyles.card, { borderColor: line, backgroundColor: field }, pane, frosted && { backgroundColor: "transparent" }]}>
      {frosted ? <CardFrost page placer={cardFrost} radius={Number(pane?.borderRadius ?? 16)} tint={pane?.backgroundColor} /> : null}
      {/* The page turns its scenery down, and so does the copy in the glass. */}
      {frosted && !isLight ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: SCENE_SHADE }]} /> : null}
      <OnPaneContext.Provider value={!!pane}>
      <View style={cardStyles.banner}>
        {covers.map((id) => {
          const cover = topicCover(id);
          return (
            <Animated.View key={id} entering={ZoomIn.springify()} style={{ flex: 1 }}>
              {cover
                ? <SmartImage source={cover} style={{ width: "100%", height: "100%" }} />
                : <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" }}><Text style={{ color: ink, fontSize: 12, fontWeight: "600" }}>{t(`welcome.topic.${id}`, id)}</Text></View>}
            </Animated.View>
          );
        })}
      </View>
      <View style={{ paddingHorizontal: 18, paddingBottom: 16 }}>
        <View style={{ marginTop: -36, marginBottom: 8, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          {avatar
            ? <Animated.View key={avatar} entering={ZoomIn.springify()}><SmartImage source={{ uri: avatar }} recyclingKey={avatar} style={[cardStyles.avatar, { borderColor: isLight ? "#fff" : "rgba(0,0,0,0.6)" }]} /></Animated.View>
            : (
              <View style={[cardStyles.avatar, cardStyles.initial, pane
                ? { borderWidth: 1, borderColor: pane.borderColor, backgroundColor: frosted ? "transparent" : covers.length ? kit.page : field }
                : { borderColor: isLight ? "#fff" : "rgba(0,0,0,0.6)", backgroundColor: isLight ? "#e4e4e7" : "#27272a" }]}
              >
                {/* Its own piece of the scene, so a cover picture never shows through the empty photo. */}
                {frosted ? <CardFrost page placer={faceFrost} radius={avatarRadius(76)} tint={kit.page} /> : null}
                {frosted && !isLight ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: SCENE_SHADE }]} /> : null}
                <Text style={{ color: muted, fontSize: 26, fontWeight: "700" }}>{initial}</Text>
              </View>
            )}
          {preview && <Text style={{ color: muted, fontSize: 12, marginBottom: 4 }}>{t("welcome.preview", "Preview")}</Text>}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 28 }}>
          <Text numberOfLines={1} style={{ color: name ? ink : muted, fontSize: 21, fontWeight: "700", flexShrink: 1 }}>{name || t("welcome.card.name", "Your name")}</Text>
          {typing === "name" && caret}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text numberOfLines={1} style={{ color: muted, fontSize: 14 }}>@{username || "username"}</Text>
          {typing === "username" && caret}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10, minHeight: 24 }}>
          {interests.length
            ? interests.slice(0, 6).map((id) => (
              <Animated.View key={id} entering={ZoomIn.springify()} style={[cardStyles.tag, { backgroundColor: field }]}>
                <Text style={{ color: ink, fontSize: 11, fontWeight: "500" }}>{t(`welcome.topic.${id}`, id.charAt(0).toUpperCase() + id.slice(1))}</Text>
              </Animated.View>
            ))
            : <View style={[cardStyles.tag, { borderWidth: 1, borderStyle: "dashed", borderColor: line }]}><Text style={{ color: muted, fontSize: 11 }}>{t("welcome.card.interests", "Your interests")}</Text></View>}
        </View>
        <View style={{ marginTop: 10, minHeight: 18 }}>
          {following > 0 && <Text style={{ color: muted, fontSize: 13 }}><Text key={following} style={{ color: ink, fontWeight: "700" }}>{formatCount(following)}</Text> {t("welcome.card.following", "following")}</Text>}
        </View>
      </View>
      </OnPaneContext.Provider>
    </View>
  );
};

const cardStyles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  banner: { height: 92, flexDirection: "row", overflow: "hidden" },
  avatar: { width: 76, height: 76, borderRadius: avatarRadius(76), borderWidth: 4 },
  initial: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  tag: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
});

function makeStyles(ink: string, muted: string, line: string, field: string, onScene?: TextStyle) {
  const scene = { ...onScene, color: muted };
  return StyleSheet.create({
    dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 12, marginBottom: 18 },
    dot: { height: 6, width: 6, borderRadius: 3 },
    title: { ...onScene, color: ink, fontSize: 26, lineHeight: 32, fontWeight: "700" },
    sub: { ...scene, fontSize: 14, lineHeight: 20, marginTop: 4, marginBottom: 18 },
    label: { ...scene, fontSize: 13, fontWeight: "500", marginBottom: 8 },
    field: { height: 56, borderRadius: 16, borderWidth: 1, borderColor: line, backgroundColor: field, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 10 },
    fieldText: { flex: 1, color: ink, fontSize: 17, fontWeight: "600" },
    input: { height: 56, borderRadius: 16, borderWidth: 1, borderColor: line, backgroundColor: field, paddingHorizontal: 16, color: ink, fontSize: 20, fontWeight: "600" },
    inputRow: { height: 56, borderRadius: 16, borderWidth: 1, borderColor: line, backgroundColor: field, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 6 },
    inputText: { color: ink, fontSize: 20, fontWeight: "600" },
    hint: { ...scene, fontSize: 13, marginTop: 8 },
    ghost: { height: 52, borderRadius: 16, borderWidth: 1, borderColor: line, backgroundColor: field, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
    ghostText: { color: ink, fontSize: 15, fontWeight: "500" },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 10, borderWidth: 1, borderColor: line, backgroundColor: field, paddingHorizontal: 14, paddingVertical: 9 },
    chipText: { color: ink, fontSize: 14, fontWeight: "500" },
    list: { borderRadius: 16, borderWidth: 1, borderColor: line, backgroundColor: field, overflow: "hidden" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
    rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: line },
    rowAvatar: { width: 44, height: 44, borderRadius: 22 },
    initial: { alignItems: "center", justifyContent: "center", backgroundColor: field },
    follow: { borderRadius: 8, paddingHorizontal: 16, paddingVertical: 7 },
    footer: { paddingTop: 24, paddingBottom: 16 },
  });
}

export default SetProfileScreen;
