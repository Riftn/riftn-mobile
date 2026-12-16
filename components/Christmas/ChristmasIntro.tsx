import React, { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { bootRevealed } from "../../libs/bootReveal";
import { getAppPrefs } from "../../hooks/useAppPrefs";
import { christmasIntroDue, christmasIntroPlan } from "../../libs/christmasIntro";
import { IS_APP_STORE_BUILD } from "../../config/storefront";
import { riftnMoveIntroShownThisOpen } from "../common/RiftnMoveIntro";
import { claimChristmasIntroOnce } from "./christmasSeen";

const PLAY_MS = 4500;
const FADE_MS = 350;
const SHOW_MS = 280;
// Give up quietly if the scene has not painted by then, so it never holds up an open.
const READY_MS = 1500;
let shownThisOpen = false;

function ChristmasScene({ onDone }: { onDone: () => void }) {
  // Load the bundled scene only on eligible opens. The native cover owns
  // dismissal even if the renderer is slow, unavailable or interrupted.
  const { WebView } = require("react-native-webview") as typeof import("react-native-webview");
  const { t, i18n } = useTranslation();
  const [{ scene, countdown }] = useState(() => christmasIntroPlan(new Date()));
  const greeting = countdown
    ? t("settings.christmasIntroCountdown", { defaultValue: "Christmas is coming..." })
    : t("settings.christmasIntroGreeting", { defaultValue: "Happy holidays" });
  const rtl = i18n.dir() === "rtl";
  const source = useMemo(() => {
    const { christmasDocument } = require("./christmasDocument") as typeof import("./christmasDocument");
    return { html: christmasDocument(scene, greeting, rtl) };
  }, [scene, greeting, rtl]);

  // The app stays visible and usable underneath until the scene has painted.
  const fade = useSharedValue(0);
  const [shown, setShown] = useState(false);
  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (!shown) { onDone(); return; }
    fade.value = withTiming(0, { duration: FADE_MS, easing: Easing.in(Easing.quad) }, (done) => {
      if (done) runOnJS(onDone)();
    });
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  const reveal = () => {
    if (shown || closing.current) return;
    setShown(true);
    fade.value = withTiming(1, { duration: SHOW_MS, easing: Easing.out(Easing.quad) });
  };

  useEffect(() => {
    if (shown) return;
    const timer = setTimeout(() => closeRef.current(), READY_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => closeRef.current(), PLAY_MS);
    const back = BackHandler.addEventListener("hardwareBackPress", () => { closeRef.current(); return true; });
    return () => { clearTimeout(timer); back.remove(); };
  }, [shown]);

  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  return (
    <Animated.View pointerEvents={shown ? "auto" : "none"} accessibilityElementsHidden={!shown} importantForAccessibility={shown ? "auto" : "no-hide-descendants"} style={[StyleSheet.absoluteFill, styles.root, rootStyle]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <WebView
          source={source}
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={({ url }) => url === "about:blank" || url.startsWith("data:text/html")}
          javaScriptEnabled
          domStorageEnabled={false}
          allowFileAccess={false}
          scrollEnabled={false}
          bounces={false}
          onMessage={({ nativeEvent }) => { if (nativeEvent.data === "painted") reveal(); }}
          onError={() => closeRef.current()}
          onContentProcessDidTerminate={() => closeRef.current()}
          onRenderProcessGone={() => closeRef.current()}
          style={styles.scene}
        />
      </View>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel={greeting} />
    </Animated.View>
  );
}

export default function ChristmasIntro() {
  const [visible, setVisible] = useState(false);
  const still = !!useReducedMotion();

  useEffect(() => {
    if (shownThisOpen || still) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const attempt = async () => {
      if (cancelled || shownThisOpen) return;
      if (!bootRevealed) { timer = setTimeout(attempt, 80); return; }
      const prefs = getAppPrefs();
      const now = new Date();
      if (!prefs.animations || !christmasIntroDue(now, prefs.christmasIntro)) return;
      // The once-per-install DeHub to Riftn jump owns this open when it plays.
      const moveSeen = IS_APP_STORE_BUILD ? "1" : await AsyncStorage.getItem("riftn.moveIntro.v1.seen").catch(() => "1");
      if (cancelled || riftnMoveIntroShownThisOpen() || moveSeen !== "1") return;
      if (!(await claimChristmasIntroOnce()) || cancelled) return;
      shownThisOpen = true;
      setVisible(true);
    };
    void attempt();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [still]);

  if (!visible) return null;
  return <ChristmasScene onDone={() => setVisible(false)} />;
}

const styles = StyleSheet.create({
  root: { backgroundColor: "hsla(0, 0%, 0%, 1)", zIndex: 10001, elevation: 10001 },
  scene: { backgroundColor: "hsla(0, 0%, 0%, 1)" },
});
