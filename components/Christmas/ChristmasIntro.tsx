import React, { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { bootRevealed } from "../../libs/bootReveal";
import { getAppPrefs } from "../../hooks/useAppPrefs";
import { christmasIntroDue } from "../../libs/christmasIntro";
import { IS_APP_STORE_BUILD } from "../../config/storefront";
import { riftnMoveIntroShownThisOpen } from "../common/RiftnMoveIntro";

/**
 * December only: a short snowy Riftn intro as the launch cover lifts. Snow
 * drifts down while the wordmark settles in, then it all fades to the app.
 * Under two seconds, a tap skips it, and Settings > Appearance turns it off.
 * Plain views moved by Reanimated, no Skia, so it ships over the air.
 * Never shown with reduced motion or with animations switched off.
 */
const PLAY_MS = 1600;
const FADE_MS = 350;
const FLAKES = 28;

let shownThisOpen = false;

type Flake = { x: number; size: number; delay: number; drift: number; speed: number };

function Snowflake({ flake, p, height }: { flake: Flake; p: SharedValue<number>; height: number }) {
  const style = useAnimatedStyle(() => {
    const t = Math.max(0, p.value - flake.delay);
    const y = -20 + t * flake.speed * (height + 40);
    return {
      opacity: t > 0 ? 0.35 + 0.65 * (flake.size / 6) : 0,
      transform: [{ translateX: flake.x + Math.sin(t * 6 + flake.drift) * 10 }, { translateY: y }],
    };
  });
  return (
    <Animated.View
      style={[styles.flake, { width: flake.size, height: flake.size, borderRadius: flake.size / 2 }, style]}
    />
  );
}

function SnowIntro({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const p = useSharedValue(0);
  const fade = useSharedValue(1);
  const closing = useRef(false);
  const flakes = useMemo<Flake[]>(
    () => Array.from({ length: FLAKES }, () => ({
      x: Math.random() * width,
      size: 2 + Math.random() * 4,
      delay: Math.random() * 0.35,
      drift: Math.random() * Math.PI * 2,
      speed: 0.7 + Math.random() * 0.6,
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    fade.value = withTiming(0, { duration: FADE_MS, easing: Easing.in(Easing.quad) }, (done) => {
      if (done) runOnJS(onDone)();
    });
  };

  useEffect(() => {
    p.value = withTiming(1, { duration: PLAY_MS + FADE_MS, easing: Easing.linear });
    const timer = setTimeout(close, PLAY_MS);
    const back = BackHandler.addEventListener("hardwareBackPress", () => { close(); return true; });
    return () => { clearTimeout(timer); back.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const logoStyle = useAnimatedStyle(() => {
    const inn = Math.min(1, p.value / 0.35);
    const e = 1 - Math.pow(1 - inn, 3);
    return { opacity: e, transform: [{ scale: 1.08 - 0.08 * e }] };
  });
  const copyStyle = useAnimatedStyle(() => {
    const c = Math.min(1, Math.max(0, (p.value - 0.25) / 0.3));
    return { opacity: c, transform: [{ translateY: 6 * (1 - c) }] };
  });

  const logoW = Math.min(width * 0.56, 280);
  const greeting = t("settings.christmasIntroGreeting");

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, rootStyle]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel={greeting}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {flakes.map((flake, i) => <Snowflake key={i} flake={flake} p={p} height={height} />)}
        </View>
        <View style={styles.center} pointerEvents="none">
          <Animated.Image
            source={require("../../assets/brand/riftn-wordmark-move.png")}
            resizeMode="contain"
            style={[{ width: logoW, height: logoW * (180 / 604) }, logoStyle]}
          />
          <Animated.View style={copyStyle}>
            <Text style={styles.title}>{greeting}</Text>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/**
 * Mounted once in App.tsx, above everything. Takes over from the launch cover
 * the moment it starts to lift, on each cold open in December.
 */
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
      if (!prefs.animations || !christmasIntroDue(new Date(), prefs.christmasIntro)) return;
      // The once-per-install DeHub to Riftn jump owns this open when it plays.
      const moveSeen = IS_APP_STORE_BUILD ? "1" : await AsyncStorage.getItem("riftn.moveIntro.v1.seen").catch(() => "1");
      if (cancelled || riftnMoveIntroShownThisOpen() || moveSeen !== "1") return;
      shownThisOpen = true;
      setVisible(true);
    };
    void attempt();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [still]);

  if (!visible) return null;
  return <SnowIntro onDone={() => setVisible(false)} />;
}

const styles = StyleSheet.create({
  root: { backgroundColor: "hsla(0, 0%, 0%, 1)", zIndex: 10001, elevation: 10001 },
  flake: { position: "absolute", left: 0, top: 0, backgroundColor: "hsla(0, 0%, 100%, 1)" },
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  title: { marginTop: 22, color: "hsla(0, 0%, 100%, 0.86)", fontSize: 15, fontWeight: "600", textAlign: "center" },
});
