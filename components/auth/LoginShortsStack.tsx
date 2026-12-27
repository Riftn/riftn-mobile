import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import { VideoView, useVideoPlayer } from "expo-video";
import { shareAudioWhenSilent } from "../../libs/videoAudioMixing";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { useSilenceOnRelease } from "../../hooks/useSilenceOnRelease";
import Reanimated, {
  runOnJS, useAnimatedReaction, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue,
} from "react-native-reanimated";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { loginClipLanes, loginTileRange } from "../../libs/login-clip-lanes";
import { steadyHeight } from "../../libs/steady-height";
import { useAppForeground } from "../../libs/visualActivity";
import LoginSign from "./LoginSign";
import { LOGIN_CLIPS as CLIPS } from "./login-clip-assets";

/**
 * The top half of the sign-in screen: two phone lanes, or three on wider screens, drifting past
 * in opposite directions, then the headline. Shares the selected clip
 * catalogue and shuffled lane order with the web drawer.
 *
 * The clips ship with the app (sources in assets/login-stack/SOURCES.txt),
 * so the sign-in screen never waits on the
 * network and can never show a feed post.
 *
 * Keep the tile and wordmark colours in their final tones.
 */
type ClipName = keyof typeof CLIPS;

const GAP = 8;
const SIDE = 10;
/** Match web's eight seconds per tile, even with shorter tablet lanes. */
const TILE_MS = 8000;
const MAX_LANES = 3;
/** The gap between one lane's clips starting and the next. */
const LANE_START_MS = 250;

/**
 * Mounted only once its tile has come into view, so opening the screen builds
 * no players at all and the first few start a frame later. Fades in on its
 * first decoded frame instead of popping in over the empty tile.
 */
function Clip({ name }: { name: ClipName }) {
  const player = useVideoPlayer(CLIPS[name].video, (p) => {
    shareAudioWhenSilent(p);
    p.muted = true;
    p.loop = true;
  });
  useSilenceOnRelease(player);
  const opacity = useRef(new Animated.Value(0)).current;
  const fadeIn = () => Animated.timing(opacity, { toValue: 1, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  useEffect(() => {
    player.play();
  }, [player]);
  // The tile's still sits underneath; the clip fades in over it once its first frame is drawn.
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
      <VideoView
        onFirstFrameRender={fadeIn}
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        // Android SurfaceView bypasses the mask and paints over the headline.
        surfaceType="textureView"
        nativeControls={false}
        allowsPictureInPicture={false}
        fullscreenOptions={{ enable: false }}
      />
    </Animated.View>
  );
}

/** Duplicate just enough of each column to fill the viewport across the seam. */
function Lane({ clips, down, tileW, height, still, line, armed }: {
  clips: ClipName[];
  down?: boolean;
  tileW: number;
  height: number;
  still: boolean;
  line: string;
  armed: boolean;
}) {
  const tileH = (tileW * 16) / 9;
  const step = tileH + GAP;
  const span = step * clips.length;
  // Lane B starts part-way down a tile, like web's -40% offset.
  const offset = down ? -tileW * 0.4 : 0;
  const tail = Math.ceil((height - offset) / step);
  const tiles = [...clips, ...Array.from({ length: tail }, (_, i) => clips[i % clips.length])];
  const progress = useSharedValue(0);
  const duration = TILE_MS * clips.length;
  // Resume from the same frame when a keyboard, sheet or app switch interrupts playback.
  const clock = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (timeSincePreviousFrame && duration > 0) {
      progress.value = (progress.value + Math.min(timeSincePreviousFrame, 64) / duration) % 1;
    }
  }, false);
  useEffect(() => {
    clock.setActive(!still);
    return () => clock.setActive(false);
  }, [clock, still]);

  const motion = useAnimatedStyle(() => ({
    transform: [{ translateY: offset - span * (down ? 1 - progress.value : progress.value) }],
  }));

  // Keep the frame loop on the UI thread. Only cross to JS at a tile boundary.
  const [range, setRange] = useState({ first: 0, end: 0 });
  useAnimatedReaction(
    () => {
      const y = span * (down ? 1 - progress.value : progress.value) - offset;
      return loginTileRange(y, height, step, GAP);
    },
    (next, prev) => {
      if (next.first !== prev?.first || next.end !== prev?.end) runOnJS(setRange)(next);
    },
  );

  return (
    <Reanimated.View style={[{ width: tileW, gap: GAP }, motion]}>
      {tiles.map((name, i) => (
        <View key={`${name}-${i}`} style={[styles.tile, { width: tileW, height: tileH, borderColor: line }]}>
          {/* The still is there from the first frame, before the clip is built. */}
          <Image source={CLIPS[name].poster} style={StyleSheet.absoluteFill} resizeMode="cover" />
          {armed && !still && i >= range.first && i < range.end ? <Clip name={name} /> : null}
        </View>
      ))}
    </Reanimated.View>
  );
}

/** Swaps the "You will own everything / and be happy." lines, e.g. for the sign-in code step. */
export interface LoginStackHeadline {
  top: string;
  accent: string;
}

const HEADLINE_OVERLAP = -32;
/** How far above the lanes' lower edge the top of the logo stands. */
const LOGO_TOP = 112;
/** How far down the tiles are fully there. */
const TOP_FADE = 56;
/** The headline's last real height, so the next opening starts in its place. */
let lastSignH = 0;
/** Before the first measure: its two lines. */
const guessSignH = () => lastSignH || 64;

export default function LoginShortsStack({ active = true, viewportHeight, reservedHeight = 360, headline }: { active?: boolean; viewportHeight?: number; reservedHeight?: number; headline?: LoginStackHeadline }) {
  const { t } = useTranslation();
  const { theme, isLight } = useAppTheme();
  const foreground = useAppForeground();
  const still = useReducedMotion() || !active || !foreground;
  const { width, height: screenH } = useWindowDimensions();
  const [lanes] = useState(() => loginClipLanes(Object.keys(CLIPS) as ClipName[]));
  const insets = useSafeAreaInsets();
  // The tiles open on their stills. The clips wait until the logo and headline
  // are in, then start a lane at a time: building four video players at once
  // held the headline half faded for a moment.
  const [signShown, setSignShown] = useState(false);
  const [armedLanes, setArmedLanes] = useState(0);
  const onArrived = useCallback(() => setSignShown(true), []);
  useEffect(() => {
    if (still || !signShown || armedLanes >= MAX_LANES) return;
    const id = setTimeout(() => setArmedLanes((n) => n + 1), armedLanes ? LANE_START_MS : 0);
    return () => clearTimeout(id);
  }, [still, signShown, armedLanes]);

  const headlineText = `${headline?.top ?? t("loginStack.headlineTop", "You will own everything")}\n${headline?.accent ?? t("loginStack.headlineAccent", "and be happy.")}`;
  const line = isLight ? "rgba(11,11,13,0.08)" : theme === "osaka" ? "rgba(80,200,255,0.4)" : "rgba(255,255,255,0.10)";

  // The screen pads 24 each side; the lanes sit 10 from the edges.
  const lanesW = width - SIDE * 2;
  const selected = [...lanes.first, ...lanes.second];
  const columns = width >= 768 ? [selected.slice(0, 3), selected.slice(3, 6), selected.slice(6)] : [lanes.first, lanes.second];
  const tileW = (lanesW - GAP * (columns.length - 1)) / columns.length;
  // Native navigation can give the sheet less space than the window reports.
  // Budget against the actual scroll frame, reserving room for the form.
  const availableHeight = viewportHeight ?? screenH - insets.top - insets.bottom;
  // The headline sits under the lanes (pulled up 32 into their fade), and the
  // lanes give up whatever it really takes. The two share one box of a set
  // height, so a headline that takes another size moves the lanes' lower edge
  // and never the sign-in options under it.
  const [signH, setSignH] = useState(guessSignH);
  // Let decorative clips give up their space to the sign-in options on short
  // screens. Keep enough height for the headline to overlap without clipping.
  const boxH = Math.floor(Math.max(signH, availableHeight - reservedHeight));
  const lanesH = boxH - signH - HEADLINE_OVERLAP;
  // The dark looks fade the pictures out behind a white logo. Black ink needs
  // them almost gone where it starts, or its top half is lost in a dark clip.
  const at = (up: number) => Math.min(1, Math.max(0, (lanesH - up) / Math.max(1, lanesH)));
  // The top fades too: the tiles drift by, and were cut in a hard line under the clock.
  const top = Math.min(0.3, TOP_FADE / Math.max(1, lanesH));
  const fade = isLight
    ? { colors: ["transparent", "#000", "#000", "rgba(0,0,0,0.12)", "transparent"] as const, locations: [0, Math.min(top, at(LOGO_TOP + 96)), at(LOGO_TOP + 96), at(LOGO_TOP + 6), at(LOGO_TOP - 50)] as const }
    : { colors: ["transparent", "#000", "#000", "transparent"] as const, locations: [0, top, 0.58, 0.92] as const };

  return (
    <View style={[styles.root, { height: boxH }]}>
      <KeepDarkScope>
        <MaskedView
          style={{ width: lanesW, marginHorizontal: SIDE - 24, flex: 1 }}
          maskElement={
            <LinearGradient {...fade} style={StyleSheet.absoluteFill} />
          }
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View style={styles.lanes}>
            {columns.map((clips, index) => <Lane key={index} clips={clips} down={index % 2 === 1} tileW={tileW} height={lanesH} still={still} line={line} armed={index < armedLanes} />)}
          </View>
        </MaskedView>
      </KeepDarkScope>
      <View style={styles.headline} onLayout={(e) => { lastSignH = e.nativeEvent.layout.height; setSignH(steadyHeight(lastSignH)); }}>
        <LoginSign text={headlineText} theme={theme} isLight={isLight} onArrived={onArrived} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "stretch" },
  lanes: { flex: 1, flexDirection: "row", gap: GAP, overflow: "hidden" },
  tile: { borderRadius: 18, borderWidth: 1, overflow: "hidden", backgroundColor: "#111" },
  // The headline is two lines (each fits on one), so the sign sits a line lower
  // than when the first line used to break in two.
  headline: { marginTop: HEADLINE_OVERLAP },
});
