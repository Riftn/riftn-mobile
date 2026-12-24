import "./libs/mixOnLaunch";
import { interruptScrolling } from "./libs/scrollActivity";
import { pendingTransfers } from "./libs/confirmed-transfer";
import { EscapedMusicNotesHost } from './components/Home/EscapedMusicNotesHost';
import { VideoDownloadProvider } from "./context/VideoDownloadContext";
import DownloadBar from "./components/Downloads/DownloadBar";
import { ScreenNames } from "./navigation/ScreenNames";
import {
  NavigationContainer,
  DarkTheme as RNDarkTheme,
  DefaultTheme as RNLightTheme,
  NavigationState,
  StackActions,
  createNavigationContainerRef,
} from "@react-navigation/native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { initialSafeAreaMetrics } from "./libs/initialSafeAreaMetrics";
import KeyboardPanView from "./components/common/KeyboardPanView";
import QuickActionsHost from "./components/common/QuickActionsHost";
import { blockQuickActions } from "./libs/quickActions";
import { bugScreenLabel } from "./libs/pageBugReport";
import { Toaster } from "sonner-native";
import { createToastTheme } from "./theme/toastTheme";
import { LIGHT_PAGE_FILL } from "./theme/colors";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { IsRestoringProvider, QueryClientProvider } from "@tanstack/react-query";
import { TokenPurchaseRecovery } from "./components/Wallet/TokenPurchaseRecovery";
import {
  queryClient,
  restoreQueryCache,
  startQueryCachePersistence,
} from "./config/queryClient";
import "./global.css";
import MagneticDockCover from "./components/common/MagneticDockCover";
import { planEarlyDock, rememberHomeReadyAfter, type EarlyDock } from "./libs/earlyDock";
import OfflinePill from "./components/common/OfflinePill";
import { useNetworkStatus } from "./hooks/useNetworkStatus";
import { PictureInPictureHost } from './components/common/PersistentVideoView';
import InAppVideoMiniPlayerHost from './components/common/InAppVideoMiniPlayer';
import LiveMiniPlayerHost from './components/LiveViewer/LiveMiniPlayer';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AppState,
  StatusBar,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as ExpoSplashScreen from "expo-splash-screen";
import {
  useFonts,
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import { FeedSuperpowersProvider } from "./context/FeedSuperpowersContext";
import { AuthProvider, useAuthState, useUser } from "./context/AuthContext";
import { recordScreenView, setScreenViewAddress } from "./services/pageView.service";
import WalletUnlockHost from "./components/auth/WalletUnlockHost";
import TwoFactorPromptHost from "./components/auth/TwoFactorPromptHost";
import { SignInArrival } from "./components/auth/SignInHandoff";
import BadgeShowcaseHost from "./components/Badge/BadgeShowcaseHost";
import { WebSocketProvider } from "./context/WebSocketContext";
import { LiveListRealtime } from "./hooks/useLiveListRealtime";
import { DMProvider } from "./context/DMContext";
import { OnboardingChecklistProvider } from "./context/OnboardingChecklistContext";
import StoriesHost from "./components/Stories/StoriesHost";
import SentGiftHost from "./components/Tip/SentGiftHost";
import { UserProfileSheetProvider } from "./context/UserProfileSheetContext";
import NewMemberRegistrar from "./components/common/NewMemberRegistrar";
import ShippedFeatureNotice from "./components/FeatureRequests/ShippedFeatureNotice";
import MessageBannerHost from "./components/Notifications/MessageBannerHost";
import OnlinePresenceHost from "./components/common/OnlinePresenceHost";
import ListeningHost from "./components/common/ListeningHost";
import RootNavigator from "./navigation/RootNavigator";
import StageNavFallback from "./components/Stages/StageNavFallback";
import { MessagingProvider } from "./context/MessagingContext";
import { PushNotificationsProvider } from "./services/push";
import { linkingConfig } from "./navigation/linking.config";
import { loadMutedState } from "./libs/videoMutedState";
import { useVolumeUpUnmuteRoot } from "./libs/volumeKeyUnmute";
import { addSharedPhotoListener, addSharedVideoListener, discardSharedVideo, takeSharedPhoto, takeSharedVideo } from "./modules/media-bridge";
import { toastError } from "./libs/toast";
import { warmVideoPreferences } from "./libs/video-preferences";
import { loadHueState } from "./libs/audioHueState";
import { useNavigationPersistence } from "./hooks/useNavigationPersistence";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { I18nextProvider } from "react-i18next";
import i18n, { isLanguageReady, languageReady, refreshActiveLanguage } from "./i18n";
import { useAppLifecycle } from "./hooks/useAppLifecycle";
import { checkForOtaUpdate } from "./libs/otaUpdates";
import { createLogger } from "./libs/logger";
import { armPerfTraceForLaunch, perfNote } from "./libs/perfTrace";
import { flushNavigationTiming, markLaunchPhase, markNavigationSettled, reportLaunchRevealed, trackNavigationTiming } from "./libs/launchTiming";
import { installJsStallMonitor } from "./libs/jsStallMonitor";
import { forceFlushBatchViews } from "./services/view.service";
import PermissionModalProvider from "./components/ui/PermissionModal";
import UpdateGate from "./components/UpdateGate";
import MessageReportHost from "./components/common/MessageReportHost";
import TranslateToHost from "./components/DM/TranslateToHost";
import EnsCardHost from "./components/common/EnsCardHost";
import MaintenanceGate from './components/MaintenanceGate';
import DimLightsOverlay from "./components/ui/DimLightsOverlay";
import TapReactionLayer from "./components/Home/TapReactionLayer";

import UploadRuntimeHost from "./components/Upload/UploadRuntimeHost";
import PostLandingOverlay from "./components/Upload/PostLandingOverlay";
import RiftnMoveIntro from "./components/common/RiftnMoveIntro";
import ChristmasIntroOnce from "./components/Christmas/ChristmasIntroOnce";
import { setUploadCacheKey, hydrateUploadStore, clearUploadStore } from "./store/upload.store";
import { CallProvider } from "./context/CallContext";
import CallModalsHost from "./components/Call/CallModalsHost";
import GuestRoomHost from "./components/LiveViewer/GuestRoomHost";
import CallMiniPlayer from "./components/Call/CallMiniPlayer";
import { StageProvider } from "./context/StageContext";
import StagesModalsHost from "./components/Stages/StagesModalsHost";
import StageRecordingMiniPlayer from "./components/Stages/StageRecordingMiniPlayer";
import RadioMiniPlayer from "./components/Music/RadioMiniPlayer";
import SpotifyMiniPlayer from "./components/Music/SpotifyMiniPlayer";
import PostReader from './components/Home/PostReader';
import AudioPostMiniPlayer from "./components/Home/AudioPostMiniPlayer";
import WalletRuntimeHost from "./components/auth/WalletRuntimeHost";
import { bootRevealed, markBootRevealed, markLaunchMotionStarted } from "./libs/bootReveal";
import { shouldDockLaunch } from "./libs/magneticDock";
import BadgeLadderSync from "./components/Badge/BadgeLadderSync";
import DefaultChainSync from "./components/common/DefaultChainSync";
import AccountLanguageSync from "./components/common/AccountLanguageSync";
import { AppThemeProvider, useAppTheme, useThemeRootStyle } from "./context/ThemeContext";
import ThemeBackdrop from "./components/theme/ThemeBackdrop";
import OnboardingChoicesApplier from "./components/Onboarding/OnboardingChoicesApplier";
import AvatarPromptHost from "./components/Onboarding/AvatarPromptHost";
import NonFollowerOfferHost from "./components/Follow/NonFollowerOfferHost";
import FollowAllOfferHost from "./components/Follow/FollowAllOfferHost";
import VotedOffToastHost from "./components/VotedOff/VotedOffToastHost";
import PostBgPickerHost from "./components/Profile/PostBgPicker";
import CoAuthorSheetHost from "./components/common/CoAuthorSheet";
import ArticleTilePickerHost from "./components/Profile/ArticleTile";
import WinterDefaultToastHost from "./components/theme/WinterDefaultToastHost";
import HalloweenGhostHost from "./components/Halloween/HalloweenGhostHost";
import { FrostedBackdropProvider } from "./components/ui/FrostedBackdrop";
import { loadIconFont } from "./libs/iconFont";
import { watchTransformOrigin } from "./libs/cdnImage";
import { isEdgeToEdgeRoute, setEdgeToEdgeMedia as publishEdgeToEdgeMedia, useEdgeToEdgeMedia } from "./libs/edgeToEdgeMedia";
import { useBottomEdgeFree } from "./libs/bottomEdgeFree";
import DarkRoomStrips from "./components/DarkRoomStrips";
import { FIRST_SCREEN_MAX_WAIT_MS, isFirstScreenReady, whenFirstScreenReady } from "./libs/firstScreenReady";
import { focusedRouteKey, revealNavChrome } from "./libs/nav-chrome-reveal";
import { tabBarDraggedAway } from "./libs/tab-bar-presence";
import ItemMenuHost from "./components/common/ItemMenuHost";

const logger = createLogger("App");

/** Full-screen players with no bottom bar of their own. */
const FULL_SCREEN_VIEWERS = new Set<string>([ScreenNames.LiveViewer, ScreenNames.StoryViewer, ScreenNames.ShortsViewer]);
const isFullScreenViewer = (name: string | undefined) => !!name && FULL_SCREEN_VIEWERS.has(name);
markLaunchPhase('appModuleReady');
armPerfTraceForLaunch();


export const navigationRef = createNavigationContainerRef();

function useSharedMediaImport(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let presenting = false;
    let previousStack: string | undefined;
    let previousRoute: ReturnType<typeof navigationRef.getCurrentRoute>;

    function appStackKey() {
      if (!navigationRef.isReady()) return undefined;
      const root = navigationRef.getRootState();
      const app = root?.routes[root.index];
      return app?.name === ScreenNames.App ? app.state?.key : undefined;
    }

    function importMedia() {
      if (!active || presenting || AppState.currentState !== "active") return;
      const target = appStackKey();
      if (!target) return;
      const current = navigationRef.getCurrentRoute();
      if (!(current?.params as { sharedPhotoId?: string } | undefined)?.sharedPhotoId) {
        const photo = takeSharedPhoto();
        if (photo?.kind === "error") {
          toastError(i18n.t("reactionInfo.fileError"));
          return;
        }
        if (photo) {
          const { id, uri, mimeType } = photo;
          navigationRef.dispatch({
            ...StackActions.push(ScreenNames.Upload, {
              sharedPhotoId: id,
              images: [{ uri, mimeType, width: 0, height: 0 }],
            }),
            target,
          });
          return;
        }
      }
      const pending = takeSharedVideo();
      if (!pending) return;
      if (pending.kind === "error") {
        toastError(i18n.t("reactionInfo.fileError"));
        return;
      }

      presenting = true;
      Alert.alert(i18n.t("converter.title"), pending.fileName, [
        {
          text: i18n.t("common.cancel"), style: "cancel", onPress: () => {
            presenting = false;
            discardSharedVideo(pending.id);
            importMedia();
          },
        },
        {
          text: i18n.t("converter.import"), onPress: () => {
            presenting = false;
            if (!active || appStackKey() !== target) {
              discardSharedVideo(pending.id);
              return;
            }
            const { id, uri, fileName, mimeType } = pending;
            const video = { uri, fileName, mimeType, width: 0, height: 0 };
            navigationRef.dispatch({ ...StackActions.push(ScreenNames.Upload, { sharedVideoId: id, video }), target });
          },
        },
      ]);
    }

    const received = addSharedVideoListener(importMedia);
    const photoReceived = addSharedPhotoListener(importMedia);
    const foreground = AppState.addEventListener("change", importMedia);
    const navigated = navigationRef.addListener("state", () => {
      const stack = appStackKey();
      const route = navigationRef.getCurrentRoute();
      const needsCheck = stack !== previousStack || (previousRoute?.name === ScreenNames.Upload && route?.key !== previousRoute.key);
      previousStack = stack;
      previousRoute = route;
      if (needsCheck) importMedia();
    });
    importMedia();
    return () => {
      active = false;
      received?.remove();
      photoReceived?.remove();
      foreground.remove();
      navigated();
    };
  }, [enabled]);
}

// Hold the native splash until BootGate lifts the curtain (see beginReveal
// there): hiding any earlier trades the splash for whatever the JS thread
// happens to be painting at that moment, which is how the cold-start flash
// looked.
ExpoSplashScreen.preventAutoHideAsync().catch(() => {
  // Ignore errors - splash screen might already be hidden
});

// Started before the first render so it runs alongside the app font and auth. The feed
// waits on it (below) so its icons are glyphs from their first frame instead
// of SVGs that swap once the font lands.
const iconFontLoad = loadIconFont();

function RestoredQueries({ children }: { children: React.ReactNode }) {
  const [restoring, setRestoring] = useState(true);
  const restore = useRef<Promise<void> | null>(null);
  useEffect(() => {
    let mounted = true;
    const finish = () => { if (mounted) setRestoring(false); };
    // A corrupt or expired snapshot must never block network queries.
    restore.current ??= restoreQueryCache();
    void restore.current.then(finish, finish);
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    if (!restoring) return startQueryCachePersistence();
  }, [restoring]);
  return (
    <QueryClientProvider client={queryClient}>
      <IsRestoringProvider value={restoring}>{children}</IsRestoringProvider>
    </QueryClientProvider>
  );
}

export default function App() {
  const { hasInternet } = useNetworkStatus();
  const [languageSettled, setLanguageSettled] = useState(isLanguageReady);
  useEffect(() => {
    let mounted = true;
    void languageReady.then(() => { if (mounted) setLanguageSettled(true); });
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    if (languageSettled && hasInternet === true) refreshActiveLanguage();
  }, [hasInternet, languageSettled]);

  // Manrope is the app's global typeface. These are bundled TTFs, not a network fetch, so the wait is negligible —
  // and `fontError` is treated as "done" so a font failure degrades to the
  // system font instead of holding the splash forever.
  const [fontsLoaded, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });
  const [fontDeadlineReached, setFontDeadlineReached] = useState(false);
  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timer = setTimeout(() => setFontDeadlineReached(true), 1000);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);
  const fontsSettled = fontsLoaded || !!fontError || fontDeadlineReached;
  // Sized images go through dehub.io; fall back to originals on networks that block it.
  useEffect(() => watchTransformOrigin(), []);
  // Capped: a stuck load must never hold the splash. Icons just stay SVG.
  const [iconFontSettled, setIconFontSettled] = useState(false);
  useEffect(() => {
    let live = true;
    const settle = () => {
      if (live) setIconFontSettled(true);
    };
    const cap = setTimeout(settle, 1000);
    void iconFontLoad.then(settle);
    return () => {
      live = false;
      clearTimeout(cap);
    };
  }, []);

  // Manrope itself is installed over the JSX runtime from index.ts, before any
  // element exists; all that is left here is holding the splash until the TTFs
  // have actually registered, so nothing paints in the fallback face first.

  // Complete any pending browser auth sessions (Supabase Google OAuth). In an
  // effect, not the render body: it was running on every re-render of the
  // root component, on the critical path of each one.
  React.useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
  }, []);

  // App lifecycle management
  // No destructuring and no `trackState`: nothing here reads the lifecycle
  // state, and opting into it would re-render the root of the app on every
  // active↔inactive transition.
  useAppLifecycle({
    onForeground: useCallback((backgroundMs: number) => {
      logger.info("App came to foreground", { backgroundMs });
      // Returning from a phone call must preserve the running session.
      // Download updates here; expo-updates applies them on the next launch.
      void checkForOtaUpdate();
    }, []),
    onBackground: useCallback(() => {
      logger.info("App went to background");
      // Flush any pending feed view batches when app goes to background
      forceFlushBatchViews();
      flushNavigationTiming();
    }, []),
  });

  // Volume up unmutes the video on screen (libs/volumeKeyUnmute).
  useVolumeUpUnmuteRoot();

  React.useEffect(() => {
    // Pre-warm persistent media settings so video/audio players have correct
    // initial values synchronously (no race condition with AsyncStorage)
    loadMutedState().catch(() => { });
    // Per-channel playback rates: read before any player mounts, so a pinned
    // rate applies to the first video of the session and not the second.
    warmVideoPreferences();
    loadHueState().catch(() => { });
  }, []);

  // Everything the preloader waits on before the navigator may mount. Fonts
  // and network resolve in parallel with the provider tree, which now mounts
  // immediately and does its boot work hidden behind the preloader instead of
  // serialised ahead of it.
  // Reachability is advisory. A stalled native probe must not prevent cached
  // content and navigation from opening; confirmed offline still shows below.
  const staged = fontsSettled && iconFontSettled && languageSettled;
  // Which of the three held the launch: fontsReady alone cannot say.
  useEffect(() => { if (languageSettled) markLaunchPhase('languageReady'); }, [languageSettled]);
  useEffect(() => { if (fontsSettled) markLaunchPhase('appFontsReady'); }, [fontsSettled]);
  useEffect(() => { if (iconFontSettled) markLaunchPhase('iconFontReady'); }, [iconFontSettled]);

  return (
    <AppThemeProvider>
      <I18nextProvider i18n={i18n}>
      <ErrorBoundary showDetails={__DEV__}>
        <RestoredQueries>
        <ThemedRootView>
          <SafeAreaProvider initialMetrics={initialSafeAreaMetrics} className="flex-1 select-none">
            <ThemeVarsLayer>
            <MaintenanceGate>
            <AuthProvider hasInternet={hasInternet}>
              <TokenPurchaseRecovery />
              <FeedSuperpowersProvider>
              <WebSocketProvider>
                {/* Someone going live (or ending) shows on every live surface at once. */}
                <LiveListRealtime />
                <DMProvider>
                  {/* Inside AuthProvider because the checklist is per wallet,
                      and above the navigator so the home card and the settings
                      row read one copy of the progress row. */}
                  <OnboardingChecklistProvider>
                    <BootGate staged={staged} />
                  </OnboardingChecklistProvider>
                </DMProvider>
              </WebSocketProvider>
              {/* Signing in no longer requires an openable wallet, so the
                  unlock has to be reachable from anywhere the app might sign
                  — post, tip, mint, stake, export. Mounted beside the tree
                  rather than inside a screen so it outlives navigation. */}
              <WalletUnlockHost />
              {/* The sign-in code step for accounts with two-step sign-in:
                  any login can pause for it, wherever it started. */}
              <TwoFactorPromptHost />
              {/* The picture that lands after a sign-in: above every screen, and
                  still there after the sign-in screen has gone. */}
              <SignInArrival />
              {/* Saves the first-run Kids / Mature choice to the account once
                  one is signed in; the setup runs before there is one. */}
              <OnboardingChoicesApplier />
              {/* Asks accounts with no profile picture to add one, a few
                  times at most, on Home or Explore. */}
              <AvatarPromptHost />
              {/* After two unfollows of non-followers in a row, offers to clear the rest. */}
              <NonFollowerOfferHost />
              <FollowAllOfferHost />
              {/* Once per post the community votes off Home: a warning toast. */}
              <VotedOffToastHost />
              {/* Your profile's text-post background, opened by holding your profile. */}
              <PostBgPickerHost />
              <CoAuthorSheetHost />
              <ArticleTilePickerHost />
              {/* Halloween 2026 only: once per device while Horror is on. */}
              <HalloweenGhostHost />
              {/* Once per phone: Winter Drops is the default now, with a way back. */}
              <WinterDefaultToastHost />
              {/* A tapped badge opens here, above whatever screen it was on. */}
              <BadgeShowcaseHost />
              {/* Report sheet for chat messages, opened from any message menu.
                  Inside AuthProvider: the sheet keeps an unsent report as an
                  account draft, which reads the signed-in user. */}
              <MessageReportHost />
              <TranslateToHost />
              {/* A .eth name tapped in any chat, DM or comment opens its card here. */}
              <EnsCardHost />
              {/* Press and hold on a person, community, event, stage, book, shop or live. */}
              <ItemMenuHost />
              {/* BNB is the starting chain unless the wallet already holds Base tokens. */}
              <DefaultChainSync />
              {/* Pushes arrive in the language the app is showing. */}
              <AccountLanguageSync />
              </FeedSuperpowersProvider>
            </AuthProvider>
            {/* Outside AuthProvider: badges draw for signed-out viewers too,
                and every one of them resolves against this scale. */}
            <BadgeLadderSync />
            {/* Double / triple tap thumbs and hearts, drawn above every card,
                bar and button so the media box can never cut them. */}
            <TapReactionLayer />
            <ThemedToaster />
            <PermissionModalProvider />
            {/* Asks builds that no longer receive updates to get one from the
                store; the policy is a database row, see UpdateGate. */}
            <UpdateGate />
            {/* Only when createAppKit actually succeeded — see reown.config.
                Rendering AppKit against a configuration that never initialised
                is what a missing REOWN_PROJECT_ID now degrades to, instead of
                a module-scope throw that killed boot before React existed. */}
            <WalletRuntimeHost />
            {/* Settings → Appearance → Dim Lights. Above every surface,
                below nothing — same stacking as web's fixed overlay. */}
            <EscapedMusicNotesHost />
            <DimLightsOverlay />
            {/* Offline is an overlay, never a replacement for the tree.
                Returning NoInternetScreen instead of the app — which is what
                this did — unmounted AuthProvider, the query cache, both
                sockets and the whole navigator every time the radio dropped
                for a second, so a lift or a Wi-Fi handoff cost the user their
                scroll position, any open sheet, and any upload in flight, and
                then paid the full boot cost again on the way back.
                useNetworkStatus debounces the drop. Now only a slim pill
                at the top: the app stays usable, loaded videos keep playing
                and pick up again by themselves when the network is back.
                Strictly `false`, never falsy: `null` is "NetInfo has not
                answered yet", and the preloader is covering that window. */}
            <OfflinePill visible={languageSettled && hasInternet === false} />
            </MaintenanceGate>
            </ThemeVarsLayer>
          </SafeAreaProvider>
        </ThemedRootView>
        </RestoredQueries>
      </ErrorBoundary>
      </I18nextProvider>
    </AppThemeProvider>
  );
}

const FILL = { flex: 1 } as const;
const LIGHT_FILL = { backgroundColor: LIGHT_PAGE_FILL } as const;

/** The root view, carrying the active theme's CSS variables to everything below it. */
const ThemedRootView: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const vars = useThemeRootStyle();
  const { isLight, isMinimal, skin } = useAppTheme();
  // The page colour is set here by value, never by class. A class colour is
  // turned light by System Light's colour pass, which draws this view through
  // a different component: every switch between System Light and a dark
  // surface (opening a live stream) then rebuilt the whole app under it, and
  // the stream never stayed open.
  const fill = isLight ? LIGHT_PAGE_FILL : isMinimal ? "#000" : skin ? skin.page : "#010305";
  // Kept between renders: a new array reads as new variables to the styling
  // library, and every styled view in the app draws again.
  const style = useMemo(() => [FILL, { backgroundColor: fill }, vars], [fill, vars]);
  return (
    <GestureHandlerRootView style={style}>
      {/* First, so everything else draws over it: a canvas theme's live
          background, which the home feed shows through. Null otherwise. */}
      <FrostedBackdropProvider backdrop={<ThemeBackdrop />}>
        {children}
      </FrostedBackdropProvider>
    </GestureHandlerRootView>
  );
};

/**
 * The theme's colour variables once more, inside the safe-area provider, for
 * everything drawn outside a screen: profile and other sheets, overlays, the
 * strips above and below the navigator. On iPhone the root view's variables
 * did not reach them, so System Light showed those parts with the dark
 * colours (black bars, white text on black). System Light also paints its
 * white here: the root's own `bg-theme-background` came out black on iPhone.
 */
const ThemeVarsLayer: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const vars = useThemeRootStyle();
  const { isLight } = useAppTheme();
  // Kept between renders, as in ThemedRootView.
  const style = useMemo(
    () => [FILL, isLight ? LIGHT_FILL : null, Platform.OS === "ios" ? vars : null],
    [vars, isLight],
  );
  // iPhone only: on Android a second set of root variables left Settings and
  // the post page header on the dark colours in System Light (black page,
  // white title). Android's screens carry their own (ScreenErrorBoundary).
  // On iPhone these are the dark values under System Light too (see
  // useThemeRootStyle), so every screen starts from the same colours.
  return <View style={style}>{children}</View>;
};

const ThemedToaster: React.FC = () => {
  const { colors } = useAppTheme();
  const toastTheme = React.useMemo(() => createToastTheme(colors), [colors]);

  return (
    <Toaster
      position="top-center"
      offset={56}
      richColors
      visibleToasts={1}
      toastOptions={{ style: toastTheme.containerStyle }}
    />
  );
};

// A shell that mounts but never reports ready (deep-link edge case, a thrown
// navigator, a layout pass that never lands) must not hold the curtain forever.
const REVEAL_FAILSAFE_MS = 5000 + FIRST_SCREEN_MAX_WAIT_MS;
// After a first screen that had to load reports ready: lets the list commit and
// its first images decode before the cover starts to lift. A screen that was
// already filled in from saved posts skips this.
const REVEAL_SETTLE_MS = 120;
// Long enough that a slow network boot is not reported as a stall.
const BOOT_STALL_MS = 15000;
// Shared, so the view is not handed a new `edges` prop on every render.
const MEDIA_EDGES: React.ComponentProps<typeof SafeAreaView>["edges"] = ["left", "right", "bottom"];

/**
 * The window's safe-area frame. It reads the full-bleed flag itself, so opening
 * or closing a Short, live room or image feed re-renders this frame only,
 * not the gate and every navigator under it.
 *
 * On Android, plain padding: there SafeAreaView applies a change of edges a
 * few frames late, while everything that makes up for it (the pages'
 * own padding, the bottom bar, an open profile) moves at once.
 */
function MediaSafeArea({ children }: { children: React.ReactNode }) {
  const edgeToEdgeMedia = useEdgeToEdgeMedia();
  const bottomFree = useBottomEdgeFree();
  const insets = useSafeAreaInsets();
  if (Platform.OS !== "android") {
    return <SafeAreaView className="flex-1" edges={edgeToEdgeMedia ? MEDIA_EDGES : undefined}>{children}</SafeAreaView>;
  }
  return (
    <View style={{
      flex: 1,
      paddingTop: edgeToEdgeMedia ? 0 : insets.top,
      paddingLeft: insets.left,
      paddingRight: insets.right,
      // Home on Android: the page runs under the system buttons (libs/bottomEdgeFree).
      paddingBottom: bottomFree ? 0 : insets.bottom,
    }}>
      {children}
    </View>
  );
}

const BootGate: React.FC<{ staged: boolean }> = ({ staged }) => {
  const { colors, pageColors, isLight, theme } = useAppTheme();
  const { isBootLoading, isSignedIn, needsUsername } = useAuthState();
  const bootStartedAt = useRef(Date.now()).current;
  const openingLaunch = useRef(!bootRevealed).current;
  // Read when the preloader lifts, to tell signed-in launches from the rest.
  const isSignedInRef = useRef(isSignedIn);
  isSignedInRef.current = isSignedIn;
  useEffect(() => trackNavigationTiming(navigationRef), []);
  // Freezes and memory warnings, tagged with the screen and theme they hit.
  const themeRef = useRef(theme);
  themeRef.current = theme;
  useEffect(() => installJsStallMonitor(
    () => (navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined),
    () => ({ theme: themeRef.current }),
  ), []);
  const user = useUser();
  const isAuthenticated = isSignedIn && !needsUsername;



  useEffect(() => {
    const wallet = user?.walletAddress || user?.address;
    if (isAuthenticated && wallet) {
      setUploadCacheKey(wallet);
      setScreenViewAddress(wallet);
      hydrateUploadStore();
      for (const operation of pendingTransfers(wallet)) {
        if (operation[0] === "fraction") {
          void import("./hooks/useFractionCheckout").then(m => m.recoverFractionTransfer(wallet, operation))
            .then(async data => {
              if (data) (await import("./hooks/useFractionMarket")).invalidateFractionQueries(queryClient, data.trade?.token_id);
            }).catch(() => { /* Receipt stays available for the next confirmation. */ });
        } else if (operation[0] === "multipost" && typeof operation[2] === "number") {
          const credits = operation[2];
          void import("./services/multipost.service").then(m => m.recoverCreditTransfer(wallet, credits))
            .then(() => queryClient.invalidateQueries({ queryKey: ["multipost", "status", wallet] }))
            .catch(() => { /* Receipt stays available for the next confirmation. */ });
        }
      }
    } else {
      setScreenViewAddress(null);
      clearUploadStore();
    }
  }, [isAuthenticated, user?.walletAddress, user?.address]);

  // Navigation persistence with error handling
  const { isReady, initialState, onStateChange } =
    useNavigationPersistence(isAuthenticated);

  // One object per palette. The container puts it straight into a context, so
  // a fresh object on each render of this gate (every user or auth update)
  // re-rendered every navigator and header that reads the navigation theme.
  const { card: navCard, border: navBorder, foreground: navText, accent: navPrimary } = pageColors;
  const navigationTheme = useMemo(() => ({
    ...(isLight ? RNLightTheme : RNDarkTheme),
    colors: {
      ...(isLight ? RNLightTheme.colors : RNDarkTheme.colors),
      // Transparent on purpose: the root view already paints this colour, and
      // every opaque full-screen layer above it is drawn again on every frame.
      // An overdraw capture on a Galaxy S24+ showed the feed painted 4+ times.
      background: "transparent",
      card: navCard,
      border: navBorder,
      text: navText,
      primary: navPrimary,
    },
  }), [isLight, navCard, navBorder, navText, navPrimary]);

  const syncMediaInsets = useCallback(() => {
    publishEdgeToEdgeMedia(isEdgeToEdgeRoute(navigationRef.getCurrentRoute()?.name));
  }, []);

  // Handle navigation state change with error protection
  const focusedKeyRef = useRef<string | undefined>(undefined);
  const focusedNameRef = useRef<string | undefined>(undefined);
  const handleStateChange = useCallback(
    (state: NavigationState | undefined) => {
      blockQuickActions();
      try {
        onStateChange(state);
        // A different screen in front (Back, swipe back, a tab, a link):
        // its header and the bottom nav come back. Params on the same
        // screen are not a change of place.
        const focusedKey = focusedRouteKey(state);
        if (focusedKey !== focusedKeyRef.current) {
          // Retained screens can lose their native drag-end when covered.
          if (focusedKeyRef.current) interruptScrolling();
          focusedKeyRef.current = focusedKey;
          revealNavChrome();
          // A swipe down to close a profile opened over a live or a story can
          // start on that profile's bar and put the bar away on every page,
          // so leaving the viewer landed on a page with no bottom bar.
          const name = navigationRef.getCurrentRoute()?.name;
          if (isFullScreenViewer(focusedNameRef.current) && !isFullScreenViewer(name)) {
            tabBarDraggedAway.value = 0;
          }
          focusedNameRef.current = name;
        }
        markNavigationSettled(navigationRef.getCurrentRoute());
        recordScreenView(navigationRef.getCurrentRoute()?.name);
        syncMediaInsets();
      } catch (error) {
        logger.error("Navigation state change error", error);
      }
    },
    [onStateChange, syncMediaInsets]
  );

  // The navigator only mounts once boot is genuinely done — RootNavigator
  // captures its initial route exactly once, from auth state, so mounting it
  // earlier would freeze the wrong route in place. Until then the preloader
  // below carries the screen alone.
  const settled = staged && !isBootLoading && isReady;
  useEffect(() => {
    if (staged) markLaunchPhase('fontsReady');
  }, [staged]);

  // ── One-load reveal ────────────────────────────────────────────────────
  // The preloader below is mounted continuously across every boot phase and
  // sits above everything, so the whole app mounts and settles underneath it:
  // auth resolving, navigation state restoring, the home shell's first layout
  // pass (header measured, feed inset applied, stories skeleton up) all
  // happen hidden. When the navigator reports ready, two painted frames are
  // enough for the header's onLayout commit to land — then the native splash
  // hides underneath our still-opaque cover. The mark then docks in the
  // measured, focused header while the feed appears around it.
  const [navReady, setNavReady] = useState(false);
  useSharedMediaImport(navReady && isAuthenticated);
  const [coverMounted, setCoverMounted] = useState(true);
  const [revealStarted, setRevealStarted] = useState(false);
  const revealingRef = useRef(false);
  const launchAuthenticated = useRef<boolean | null>(null);
  if (settled && launchAuthenticated.current === null) launchAuthenticated.current = isAuthenticated;
  const [dockLaunch, setDockLaunch] = useState(false);
  // Early logo flight (libs/earlyDock): planned once, as the app is about to
  // build Home. The navigator then mounts two frames later, so the flight is
  // already running natively before JavaScript gets busy.
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const earlyPlan = useRef<EarlyDock | null | undefined>(undefined);
  const settledAt = useRef(0);
  if (settled && earlyPlan.current === undefined) {
    settledAt.current = Date.now();
    earlyPlan.current = Platform.OS === "android" && openingLaunch && isAuthenticated
      ? planEarlyDock(windowWidth, windowHeight) : null;
  }
  const early = earlyPlan.current ?? null;
  const [earlyGo, setEarlyGo] = useState(false);
  useEffect(() => {
    if (!settled || !early) return;
    ExpoSplashScreen.hideAsync().catch(() => { });
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setEarlyGo(true)); });
    return () => { cancelAnimationFrame(first); if (second) cancelAnimationFrame(second); };
  }, [settled, early]);
  const mountNav = settled && (!early || earlyGo);

  const beginReveal = useCallback(() => {
    if (revealingRef.current) return;
    revealingRef.current = true;
    markBootRevealed();
    if (settledAt.current) rememberHomeReadyAfter(Date.now() - settledAt.current);
    reportLaunchRevealed({ signedIn: isSignedInRef.current, theme });
    // Native splash hands off underneath the opaque cover: by the time it is
    // gone, the RN view above it already paints the same black-and-mark.
    ExpoSplashScreen.hideAsync().catch(() => { });
    perfNote(`dock launch: opening ${openingLaunch} signedIn ${launchAuthenticated.current} sinceBoot ${Date.now() - bootStartedAt}ms`);
    setDockLaunch(shouldDockLaunch(Platform.OS, openingLaunch, launchAuthenticated.current === true, Date.now() - bootStartedAt));
    setRevealStarted(true);
  }, [theme, bootStartedAt, openingLaunch]);

  useEffect(() => {
    if (!staged || !navReady) return;
    let cancelled = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let paintFrame = 0;
    // First painted frame proves the shell composited. Then the first screen
    // gets to fill in (Home waits for its first feed page, capped) so the
    // logo lands on a finished page, not on skeletons and posts popping in.
    // The short tail after it covers the list's commit and the
    // header-measurement pass without being perceptible.
    const frame = requestAnimationFrame(() => {
      markLaunchPhase('firstScreenWait');
      const alreadyFilled = isFirstScreenReady();
      void whenFirstScreenReady().then(() => {
        markLaunchPhase('firstScreenReady');
        if (cancelled) return;
        paintFrame = requestAnimationFrame(() => {
          if (alreadyFilled) { beginReveal(); return; }
          settleTimer = setTimeout(() => {
            if (cancelled) return;
            beginReveal();
          }, REVEAL_SETTLE_MS);
        });
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if (paintFrame) cancelAnimationFrame(paintFrame);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [staged, navReady, beginReveal]);

  // A launch that never gets past the preloader reports nothing else — every
  // other log path lives in screens it never reaches — so one still up after
  // BOOT_STALL_MS says which gate it is waiting on. Read through a ref so the
  // single timer sees the latest values, not the ones from the first render.
  const bootGatesRef = useRef({ staged, isBootLoading, isReady, settled, navReady, theme });
  bootGatesRef.current = { staged, isBootLoading, isReady, settled, navReady, theme };
  useEffect(() => {
    const startedAt = Date.now();
    const timer = setTimeout(() => {
      if (revealingRef.current) return;
      logger.error("Boot stalled behind the preloader", {
        ...bootGatesRef.current,
        elapsedMs: Date.now() - startedAt,
      });
    }, BOOT_STALL_MS);
    return () => clearTimeout(timer);
  }, []);

  // Failsafe. Armed only once the navigator is mounted, so what it uncovers is
  // always the real app: `settled` waits on auth boot, which waits on a token
  // refresh over the network, and a slow connection makes that window minutes
  // wide. Timing out on it would trade a covered wait for a bare black screen.
  useEffect(() => {
    if (!settled) return;
    const timer = setTimeout(beginReveal, REVEAL_FAILSAFE_MS);
    return () => clearTimeout(timer);
  }, [settled, beginReveal]);

  return (
    <>
      <DarkRoomStrips />
      {mountNav ? (
        <MediaSafeArea>
          <StatusBar
            barStyle={isLight ? "dark-content" : "light-content"}
            backgroundColor={colors.background}
          />
          <ErrorBoundary
            showDetails={__DEV__}
            onError={(error) => {
              logger.error("Navigation error boundary caught", error);
            }}
          >
            <NavigationContainer
              ref={navigationRef}
              linking={linkingConfig}
              initialState={initialState}
              onStateChange={handleStateChange}
              theme={navigationTheme}
              onReady={() => {
                focusedKeyRef.current = focusedRouteKey(navigationRef.getRootState());
                markLaunchPhase('navigationReady');
                logger.info("Navigation container ready");
                markNavigationSettled(navigationRef.getCurrentRoute());
                setNavReady(true);
                syncMediaInsets();
              }}
            >
              <PushNotificationsProvider>
                <StageProvider>
                  <UserProfileSheetProvider>
                    <MessagingProvider>
                      <CallProvider>
                        <VideoDownloadProvider>
                        <QuickActionsHost getScreen={() => bugScreenLabel(navigationRef.getCurrentRoute())}>
                        <KeyboardPanView>
                          <RootNavigator />
                        </KeyboardPanView>
                        <PictureInPictureHost />
                        <InAppVideoMiniPlayerHost />
                        <LiveMiniPlayerHost />
                        <NewMemberRegistrar />
                        <ShippedFeatureNotice />
                        <OnlinePresenceHost />
                        <ListeningHost />
                        <GuestRoomHost />
                        <CallModalsHost />
                        <CallMiniPlayer />
                        {/* New messages while the app is open: pull down to reply. */}
                        <MessageBannerHost />
                        <StagesModalsHost />
                        <StoriesHost />
                        <SentGiftHost />
                        <StageNavFallback navigationRef={navigationRef} />
                        <StageRecordingMiniPlayer />
                        <RadioMiniPlayer />
                        <AudioPostMiniPlayer />
                        <PostReader />
                        <SpotifyMiniPlayer />
                        </QuickActionsHost>
                        {/* Video saves in progress, under the top nav on every screen. */}
                        <DownloadBar />
                        </VideoDownloadProvider>
                      </CallProvider>
                    </MessagingProvider>
                  </UserProfileSheetProvider>
                </StageProvider>
              </PushNotificationsProvider>
            </NavigationContainer>
          </ErrorBoundary>
        </MediaSafeArea>
      ) : null}
      <UploadRuntimeHost />
      {/* Above the navigator: a new post's landing flies from the composer to Home. */}
      <PostLandingOverlay />
      {/* The preloader. Opaque, edge-to-edge, above everything; taps land on
          it until the fade starts, which is the point — there is nothing to
          interact with underneath until the reveal begins. */}
      {coverMounted && (
        <MagneticDockCover reveal={revealStarted} enabled={dockLaunch} early={early} onComplete={() => { markLaunchMotionStarted(); setCoverMounted(false); }} />
      )}
      {/* Once per install: the jump from DeHub to Riftn, after the preloader lifts. */}
      <RiftnMoveIntro />
      {/* December: a short snowy intro as the preloader lifts (off in Settings). */}
      <ChristmasIntroOnce />
    </>
  );
};
