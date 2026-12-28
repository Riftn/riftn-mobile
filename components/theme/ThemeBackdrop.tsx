import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import { useAppTheme } from "../../context/ThemeContext";
import { isBackdropOnScreen, isThemeBackdropVisible, subscribeThemeBackdrop } from "../../libs/themeBackdrop";
import { isAmbientHeld, subscribeAmbientHold, isAnyListScrolling, subscribeListsMoving, subscribeListsIdle, isFeedScrolling, subscribeFeedScrollStart, subscribeFeedSettled } from "../../libs/scrollActivity";
import { createLogger } from "../../libs/logger";
import { visualActivity } from "../../libs/visualActivity";
import { deviceTier, sceneMovesOnScroll } from "../../libs/deviceTier";
import GlassBackdrop from './GlassBackdrop';
import WinterBackdrop from './WinterBackdrop';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, withTiming } from "react-native-reanimated";
import type { WebViewMessageEvent } from "react-native-webview";
import { FROST_ENABLED, frostClock, getBackdropFrost, isFrostClockRead, subscribeBackdropFrost, setBackdropFrost, setBackdropFrostSize, showBackdropFrost } from "../../libs/backdropFrost";
import { FROST_SNAPSHOT_SCRIPT } from "../../libs/backdropFrostScript";
import { keepFrost, readKeptFrost } from "../../libs/keptFrost";
import { afterListsQuiet } from "../../libs/scrollActivity";

const log = createLogger("ThemeBackdrop");
const sceneHeld = Platform.OS === "android" ? isAmbientHeld : isAnyListScrolling;
const MOVES_ON_SCROLL = sceneMovesOnScroll();

/**
 * The live background of web's canvas themes, running behind the app.
 *
 * assets/theme-backdrop/index.html is dehubweb's own background code — the
 * Three.js scenes for Cosmic, Hazy Nights, Swarms, War, Osaka and Jungle and
 * the 2D canvas for Lava Lamp — bundled unchanged by
 * scripts/theme-backdrop/build.js. Running the same code keeps the phone
 * identical to the site and means a background changed on web is one rebuild
 * away here, not a port.
 *
 * Glass and Winter use native backgrounds instead.
 *
 * It sits under the navigator at the root. Every screen is see-through to it,
 * each page fill a veil of the theme's page colour (libs/jsx/shape.js), so it
 * runs while the app is active (libs/themeBackdrop).
 *
 * The page loads with https://dehub.io/ as its base, the way the photo editor
 * loads its canvas, so Osaka's rain loop streams from the site as a
 * same-origin video (a WebGL texture needs that) instead of shipping in the
 * app.
 */

const PAGE = require("../../assets/theme-backdrop/index.html");

let pageHtml: Promise<string> | null = null;
function loadPage(): Promise<string> {
  if (!pageHtml) {
    pageHtml = (async () => {
      const asset = Asset.fromModule(PAGE);
      await asset.downloadAsync();
      if (!asset.localUri) throw new Error("backdrop page has no local file");
      return FileSystem.readAsStringAsync(asset.localUri);
    })();
    pageHtml.catch(() => {
      // A failed read must not stick: the next theme switch tries again.
      pageHtml = null;
    });
  }
  return pageHtml;
}

// Old and low-memory phones (libs/deviceTier). "low" draws the theme scene
// once and holds that frame, so the art is still there but the WebView and
// its GL context stop competing with the feed for the GPU. "veryLow" skips
// the scene: its renderer alone is memory such a phone needs for the feed.
const TIER = deviceTier();
const STILL_SCENE = TIER === "low";
const NO_SCENE = TIER === "veryLow";
/**
 * The system can take the scene's renderer away (a busy phone, or the app left
 * in the background). It comes back after the first of these, then the next;
 * a phone that keeps taking it away keeps the plain page colour.
 */
export const SCENE_RETRY_MS = [1500, 10_000, 60_000];
/** How long the scene runs on after it is first seen, before it is held. */
const STILL_AFTER_MS = 1500;
/** Held by then even if it never said it was drawn. */
const STILL_AT_LATEST_MS = 60_000;

const COVER_FADE_MS = 700;
/** The scene as it looked last time, over the empty page until the scene itself is drawn. */
function LastScene({ uri, gone }: { uri: string; gone: boolean }) {
  const [over, setOver] = useState(false);
  const seen = useSharedValue(1);
  useEffect(() => {
    seen.value = gone ? withTiming(0, { duration: COVER_FADE_MS }) : 1;
    if (!gone) return setOver(false);
    const done = setTimeout(() => setOver(true), COVER_FADE_MS + 40);
    return () => clearTimeout(done);
  }, [gone, seen]);
  const style = useAnimatedStyle(() => ({ opacity: seen.value }));
  if (over) return null;
  return (
    <Animated.View testID="last-scene" style={[StyleSheet.absoluteFill, style]}>
      <Image source={{ uri }} fadeDuration={0} resizeMode="stretch" style={styles.last} />
    </Animated.View>
  );
}

const ThemeBackdrop: React.FC = () => {
  const { skin, theme, themeHues, brandColors, isLight } = useAppTheme();
  const dim = skin?.dim ?? 1;
  // Winter and Glass draw natively and set their own frost.
  const ownFrost = theme === 'winter' || theme === 'glass';
  // Scroller Light runs as `scroller` with a skin, but its pages are white:
  // Scroller's dark scene (and the frost it posts to feed cards) showed
  // through the light pages as a black, empty screen. It draws no scene, as
  // System Light draws none.
  const usesWebScene = !!skin && !isLight && !ownFrost && !NO_SCENE;
  // Theme Color is read when the page loads, and pushed live after that
  // (see the effect below), so changing it never reloads the scene.
  const colorsRef = useRef({ themeHues, brandColors });
  colorsRef.current = { themeHues, brandColors };
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const retries = useRef(0);
  const webRef = useRef<WebView>(null);
  const size = useRef({ width: 0, height: 0 });
  const [last, setLast] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(false);
  const kept = useRef(false);
  const showLast = useCallback(() => {
    const uri = usesWebScene ? readKeptFrost(theme, size.current.width, size.current.height) : null;
    setDrawn(false);
    setLast(uri);
    setBackdropFrost(uri);
  }, [theme, usesWebScene]);
  // One object per page: a new `source` identity reloads the WebView.
  const source = useMemo(() => (html ? { html, baseUrl: "https://dehub.io/" } : null), [html]);

  useEffect(() => {
    setFailed(false);
    retries.current = 0;
    // A new theme draws a new wallpaper: cards drop the old frost until the
    // new scene posts its own.
    kept.current = false;
    if (!ownFrost) showLast();
    if (!usesWebScene) {
      setHtml(null);
      return;
    }
    let cancelled = false;
    // Let the first screen draw before a WebView and a GL context compete
    // with it for the main thread.
    const timer = setTimeout(() => {
      loadPage()
        .then((page) => {
          if (cancelled) return;
          const { themeHues: hues, brandColors: brand } = colorsRef.current;
          const named = `<script>window.__BACKDROP_THEME=${JSON.stringify(theme)};window.__BACKDROP_ANDROID=${Platform.OS === "android"};window.__BACKDROP_DIM=${dim};window.__BACKDROP_HUES=${JSON.stringify(hues)};window.__BACKDROP_BRAND=${JSON.stringify(brand)};</script>`;
          // Lava's white blobs otherwise wash out white page text. Reduce
          // only the artwork luminance; native bento surfaces stay untouched.
          const nativeContrast = Platform.OS === "android" && theme === "lavalamp"
            ? `<style>html[data-theme="lavalamp"] canvas{filter:brightness(.45);}</style>`
            : "";
          // The frosted wallpaper copy feed cards paint behind themselves.
          const frost = FROST_ENABLED ? `<script>${FROST_SNAPSHOT_SCRIPT}</script>` : "";
          setHtml(page.replace("<head>", `<head>${named}${nativeContrast}${frost}`));
        })
        .catch((e) => log.warn("Theme backdrop unavailable", e));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [usesWebScene, theme, dim, ownFrost, showLast]);

  useEffect(() => {
    kept.current = false;
    webRef.current?.injectJavaScript(
      `window.dehubBackdrop&&window.dehubBackdrop.setColors(${JSON.stringify(themeHues)},${JSON.stringify(brandColors)});true;`,
    );
  }, [themeHues, brandColors]);

  // Web's own pause gate: stop drawing whenever nothing can see the frames.
  // Also held while the home feed is moving. The phone draws this WebView
  // inside the app's own frame, so a live 3D scene and a fling share one GPU
  // budget: traced on a Galaxy S24+ under Cosmic, the render thread spent
  // ~9ms a frame against 8.3ms at 120Hz, most of it waiting on the GPU. The
  // scene holds its last frame through the fling and resumes on settle.
  // Recent iPhones have the room, so there it keeps moving (sceneMovesOnScroll)
  // and only the card frost copy, which repaints every card, waits.
  const stillRef = useRef(false);
  const sync = useCallback(() => {
    const moving = sceneHeld();
    const running = !stillRef.current && visualActivity.isVisualActive() && isThemeBackdropVisible() && (MOVES_ON_SCROLL || !moving);
    webRef.current?.injectJavaScript(
      `if(window.__dehubListMoving&&${!moving})window.__dehubListsRestedAt=Date.now();window.__dehubListMoving=${moving};window.dehubBackdrop&&window.dehubBackdrop.pause(${running ? "false" : "true"});true;`,
    );
  }, []);

  // Hold the scene on its first frames for good on a "low" phone.
  const stillTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const holdIn = useCallback((ms: number) => {
    clearTimeout(stillTimer.current);
    stillTimer.current = setTimeout(() => {
      stillRef.current = true;
      sync();
    }, ms);
  }, [sync]);
  const onLoadEnd = useCallback(() => {
    stillRef.current = false;
    sync();
    // These are the slow phones: a fixed wait held the scene before its first
    // frame, which left the page empty behind the cards. It is held once drawn.
    if (STILL_SCENE) holdIn(STILL_AT_LATEST_MS);
  }, [holdIn, sync]);
  useEffect(() => () => clearTimeout(stillTimer.current), []);

  useEffect(() => {
    const unsubscribeActivity = visualActivity.subscribe(sync);
    const unsubscribe = subscribeThemeBackdrop(sync);
    const motion = Platform.OS === "android"
      ? [subscribeAmbientHold(sync)]
      : [subscribeListsMoving(sync), subscribeListsIdle(sync)];
    return () => {
      unsubscribeActivity();
      unsubscribe();
      motion.forEach(off => off());
    };
  }, [sync]);

  // The renderer can be killed under memory pressure; without a handler that
  // takes the app down with it on Android. Drop the backdrop instead — the
  // page colour underneath still reads as the theme — and bring it back a
  // little later, once someone is looking.
  const onGone = useCallback(() => {
    log.warn("Theme backdrop renderer went away");
    showLast();
    setFailed(true);
  }, [showLast]);
  useEffect(() => {
    const wait = SCENE_RETRY_MS[retries.current];
    if (!failed || wait === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      if (!visualActivity.isVisualActive()) return;
      timer = setTimeout(() => { retries.current += 1; setFailed(false); }, wait);
    };
    const off = visualActivity.subscribe(arm);
    arm();
    return () => { clearTimeout(timer); off(); };
  }, [failed]);

  const onMessage = useCallback((e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (typeof msg?.frost !== "string" || !msg.frost.startsWith("data:image/")) return;
      showBackdropFrost(msg.frost);
      if (msg.drawn) {
        setDrawn(true);
        if (!kept.current) {
          kept.current = true;
          const { width, height } = size.current;
          afterListsQuiet(() => { void keepFrost(theme, width, height, msg.frost); });
        }
      }
      if (STILL_SCENE && msg.drawn && !stillRef.current) holdIn(STILL_AFTER_MS);
    } catch {
      // Not ours.
    }
  }, [holdIn, theme]);

  // While a feed moves, tick the frost clock every frame so each card keeps
  // the right part of the wallpaper behind it; idle otherwise.
  const ticker = useFrameCallback(() => {
    frostClock.value = frostClock.value + 1;
  }, false);
  useEffect(() => {
    if (!FROST_ENABLED || !(usesWebScene || ownFrost) || failed) return;
    let stop: ReturnType<typeof setTimeout> | undefined;
    const syncClock = () => {
      clearTimeout(stop);
      if (!getBackdropFrost() || !isFrostClockRead() || !visualActivity.isVisualActive() || !isBackdropOnScreen()) {
        ticker.setActive(false);
      } else if (isFeedScrolling()) {
        ticker.setActive(true);
      } else {
        // Finish the last layout pass without measuring every card for
        // another half-second after the native list has already stopped.
        stop = setTimeout(() => ticker.setActive(false), 48);
      }
    };
    const unsubscribes = [
      subscribeFeedScrollStart(syncClock), subscribeFeedSettled(syncClock),
      subscribeBackdropFrost(syncClock), visualActivity.subscribe(syncClock),
      subscribeThemeBackdrop(syncClock),
    ];
    syncClock();
    return () => {
      clearTimeout(stop);
      unsubscribes.forEach(unsubscribe => unsubscribe());
      ticker.setActive(false);
    };
  }, [ticker, usesWebScene, ownFrost, theme, failed]);
  if (!skin || isLight) return null;
  if (theme === 'glass') return <GlassBackdrop frost />;
  if (theme === 'winter') return <WinterBackdrop />;

  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        size.current = { width, height };
        setBackdropFrostSize(width, height);
        if (!getBackdropFrost()) showLast();
      }}
      style={[StyleSheet.absoluteFill, { backgroundColor: skin.page }]}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {source && !failed ? (
        <WebView
          key={theme}
          ref={webRef}
          source={source}
          originWhitelist={["*"]}
          javaScriptEnabled
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          setSupportMultipleWindows={false}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          // No offscreen layer, even while the scene is paused for a scroll:
          // the WebView still invalidates every frame then, so a hardware layer
          // was re-rendered each frame and only added a full-screen copy (traced
          // on a Galaxy S24+ under Cosmic: about 1ms more GPU per fling frame).
          onLoadEnd={onLoadEnd}
          onMessage={onMessage}
          onRenderProcessGone={onGone}
          onContentProcessDidTerminate={onGone}
          style={[styles.web, { backgroundColor: skin.page }]}
        />
      ) : null}
      {last ? <LastScene uri={last} gone={drawn} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  web: { flex: 1 },
  last: { width: "100%", height: "100%" },
});

export default memo(ThemeBackdrop);
