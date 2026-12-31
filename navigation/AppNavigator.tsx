import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useUser } from "../context/AuthContext";
import { getAvatarUrl } from "../libs/misc";
import { warmFeedImage } from "../components/common/SmartImage";
import { warmPinnedCommunities } from "../components/Communities/PinnedCommunities";
import { InteractionManager, Platform, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { ScreenNames } from "./ScreenNames";
import type { AppStackParamList } from "./types";
import type { OpenFrom } from "../libs/videoOpening";
import { feedDetailRouteId, shortsViewerRouteId } from "./feedDetailRouteId";
import BottomTabNavigator from "./BottomTabNavigator";
import { withScreenBoundary, withSolidScreenBoundary } from "../components/common/ScreenErrorFallback";
import { useAuthState } from "../context/AuthContext";
import { DrawerProvider, useDrawer } from "../context/DrawerContext";
import { OverPages } from "../components/common/WindowEdges";
import AppDrawer from "../components/Home/AppDrawer";
import { useAppTheme } from "../context/ThemeContext";
import { LIGHT_PAGE_FILL } from "../theme/colors";
import { minimalPage } from "../theme/minimal";
import { deferredScreen, preloadDeferredScreen } from "./deferredScreen";
import { storefrontRoute, tokenRoute } from "../components/common/StorefrontGate";
import AppWideTabBar from "./AppWideTabBar";
import { useAfterLaunch } from "../libs/bootReveal";
import { frontRouteName, noteFrontRoute } from "../libs/tab-bar-presence";
import { useBannedAccount } from "../hooks/useBannedAccount";
import { useGateToHome } from "../hooks/useGateToHome";
import TeamSessionPill from "../components/TeamSessionPill";
import { navigationRef } from "../App";
import { isPuttingPageBack, mayPutPageBack, noteNavigationAction, notePageBackCancelled, notePageLeaving, notePageShown, onNavigationState, setPuttingPageBack, subscribePageEvents, takePeekCancel } from "../libs/returnTrip";
import { standsOverWindow } from "./ownWindow";
import { holdThemeBackdrop } from "../libs/themeBackdrop";
import { isProfileCovering } from "../libs/profileCover";
import { TabBarHideProvider } from "../context/TabBarHideContext";
import ChatRouteShell from "../components/DM/ChatRouteShell";
import CoveredPageFade from "./CoveredPageFade";
import StoryViewerRoute from "../components/Stories/StoryViewerRoute";

/**
 * Native stack, not @react-navigation/stack.
 *
 * The JS stack drives push, pop and the back-swipe from JavaScript, so a busy
 * thread — settling a feed, decoding images, mounting a video player — shows up
 * directly as a stuttering transition. Native stack hands all three to
 * UINavigationController and Android fragments, where a busy JS thread cannot
 * reach them. react-native-screens is already a dependency and
 * @react-navigation/native-stack was already in package.json, unused.
 *
 * What that costs: cardStyleInterpolator has no native equivalent, so the two
 * hand-written slide-up interpolators are gone. `presentation: 'modal'` with
 * `animation: 'slide_from_bottom'` is the platform's own version of the same
 * gesture, including its dismiss drag — which is also why the tuned
 * gestureResponseDistance values are gone: they existed to tune a JS-driven
 * gesture that no longer exists. The SignIn overlay fade goes the same way; a
 * native modal presentation dims for itself.
 */
const Stack = createNativeStackNavigator<AppStackParamList>();

/** How long a page takes to slide in on iPhone; Android's fade is in res/anim (220). */
const IOS_PAGE_OPEN_MS = 250;

/**
 * getComponent returns a cached, lightweight route shell. The destination's
 * module and content mount after its native entrance, so the first tap does
 * not pay for a page's import graph before anything starts moving.
 */
// The two live screens used to sit inside a Livepeer client built with an API
// key bundled into the app. Nothing on either screen read that client, and
// the key is gone; they load like any other screen now.
const getLiveProducerScreen = () => deferredScreen('LiveProducer', () => require("../screens/LiveProducerScreen").default);

function LiveViewerShell({ route }: { route?: { params?: { poster?: string; card?: OpenFrom } } }) {
  const LiveLoadingPoster = require("../components/LiveViewer/LiveLoadingPoster").default;
  return (
    <View className="flex-1 dark-surface bg-black">
      <LiveLoadingPoster uri={route?.params?.poster} card={route?.params?.card} />
    </View>
  );
}
const getLiveViewerScreen = () => deferredScreen('LiveViewer', () => require("../screens/LiveViewerScreen").default, LiveViewerShell);

// The mini app player and its developer mode are one deferred screen, so
// storefrontRoute hands both routes the same wrapper: one web path for both.
const miniAppWebPath = (p: Record<string, any> | undefined) =>
  p?.slug ? `/apps/${encodeURIComponent(String(p.slug))}` : "/apps/dev";

// The pages a tap from a notification or a feed card opens. Their modules load
// once the app has settled (see useWarmScreens), so the first open draws the
// real page on the slide's first frame instead of a grey sketch that then
// swaps for a differently shaped skeleton.
type DeferredEntry = [key: string, load: () => React.ComponentType<any>];
const FEED_DETAIL: DeferredEntry = ['../screens/FeedDetailScreen#default', () => require("../screens/FeedDetailScreen").default];
const REMIX_LIST: DeferredEntry = ['../screens/RemixListScreen#default', () => require("../screens/RemixListScreen").default];
const POST_RESOLVER: DeferredEntry = ['../screens/PostResolverScreen#default', () => require("../screens/PostResolverScreen").default];
const PROFILE: DeferredEntry = ['../screens/ProfileScreen#default', () => require("../screens/ProfileScreen").default];
const CHAT: DeferredEntry = ['../screens/ChatScreen#default', () => require("../screens/ChatScreen").default];
const COMMUNITY_DETAIL: DeferredEntry = ['../screens/CommunityDetailScreen#default', () => require("../screens/CommunityDetailScreen").default];
const FOLLOW_LIST: DeferredEntry = ['../screens/FollowListScreen#default', () => require("../screens/FollowListScreen").default];
const UPLOAD: DeferredEntry = ['../screens/UploadScreen#default', () => require("../screens/UploadScreen").default];
const IMAGE_VIEWER: DeferredEntry = ['../screens/ImageViewerScreen#default', () => require("../screens/ImageViewerScreen").default];
const ACCOUNT_SETTINGS: DeferredEntry = ['../screens/AccountSettingsScreen#default', () => require("../screens/AccountSettingsScreen").default];
const SEARCH: DeferredEntry = ['../screens/SearchScreen#default', () => require("../screens/SearchScreen").default];
const LIVE_CHAT: DeferredEntry = ['../screens/LiveChatScreen#default', () => require("../screens/LiveChatScreen").default];
const WARM_SCREENS = [UPLOAD, FEED_DETAIL, IMAGE_VIEWER, PROFILE, POST_RESOLVER, CHAT, COMMUNITY_DETAIL, FOLLOW_LIST, SEARCH, ACCOUNT_SETTINGS, LIVE_CHAT];
// Signed out, the pages a guest can open: a post, its pictures, a community,
// a follow list and Explore. Without these a guest's first post opened behind
// a grey sketch for the length of the slide.
const GUEST_WARM_SCREENS = [FEED_DETAIL, IMAGE_VIEWER, POST_RESOLVER, COMMUNITY_DETAIL, FOLLOW_LIST, SEARCH];
// The bottom bar's other pages and the bell's drawer are not deferred screens:
// their modules are read on the first tap. Reading them ahead of it leaves
// that tap with only the page to draw. Search above is also the Explore tab.
const WARM_MODULES: (() => unknown)[] = [
  () => require("../screens/DirectMessagesScreen"),
  () => require("../screens/AIChatScreen"),
  () => require("../screens/NotificationScreen"),
];

/**
 * The composer. On Android it is a sheet over the page it opened from, like
 * the notifications drawer: the route is a transparentModal that does not
 * animate, and the composer slides, follows the finger and springs back by
 * itself (hooks/useComposerSheet). It renders straight away, never behind a
 * route shell, so the sheet rises with the real composer and its keyboard on
 * the first frames; its module is warmed with WARM_SCREENS. iOS keeps its
 * native modal sheet.
 */
const getUploadScreen = Platform.OS === 'android'
  ? () => require("../screens/UploadScreen").default
  : () => deferredScreen(...UPLOAD);
const UPLOAD_OPTIONS = Platform.OS === 'android'
  ? {
      presentation: 'transparentModal' as const,
      contentStyle: { backgroundColor: 'transparent' },
      animation: 'none' as const,
    }
  : {
      presentation: 'modal' as const,
      animation: 'slide_from_bottom' as const,
      gestureDirection: 'vertical' as const,
      gestureEnabled: true,
    };

/**
 * Every page of the main stack. On a canvas theme the page under a moving one
 * must not show through it, so it fades out of the way (CoveredPageFade).
 * Sheets and modals keep withSolidScreenBoundary.
 */
const withPageLayout: typeof withScreenBoundary = (args) => Platform.OS === "web"
  ? withScreenBoundary(args)
  : <CoveredPageFade navigation={args.navigation} routeKey={args.route.key}>{withScreenBoundary(args)}</CoveredPageFade>;

/**
 * Load the pages a tap opens, one per idle moment, a few seconds after the
 * app settles: WARM_SCREENS and WARM_MODULES signed in, GUEST_WARM_SCREENS
 * signed out.
 */
function useWarmScreens(isAuthed: boolean) {
  useEffect(() => {
    const screens = isAuthed ? WARM_SCREENS : GUEST_WARM_SCREENS;
    const modules = isAuthed ? WARM_MODULES : [];
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    const next = (i: number) => {
      if (cancelled || i >= screens.length + modules.length) return;
      task = InteractionManager.runAfterInteractions(() => {
        if (cancelled) return;
        if (i < screens.length) preloadDeferredScreen(...screens[i]);
        else modules[i - screens.length]();
        setTimeout(() => next(i + 1), 250);
      });
    };
    const timer = setTimeout(() => next(0), 4000);
    return () => { cancelled = true; clearTimeout(timer); task?.cancel(); };
  }, [isAuthed]);
}

/**
 * Routes drawn as a sheet over the page they opened from. A page pushed on top
 * of one freezes everything under it; on Back the drawer and the page behind it
 * then had to wake up before they could paint, and the phone showed ~170ms of
 * black between the post and the notification list. The tabs stay awake while
 * a drawer sits right over them, and the drawer itself never freezes.
 */
const DRAWER_ROUTES = new Set<string>([
  ScreenNames.Notifications, ScreenNames.ImageFeed, ScreenNames.ShortsViewer, ScreenNames.StoryViewer,
  // The Android composer sheet: the page shows under it while it is dragged.
  ...(Platform.OS === 'android' ? [ScreenNames.Upload, ScreenNames.SignIn] : []),
]);
function opensDrawerOverRoot(state: { routes: { name: string }[] }): boolean {
  const above = state.routes[1];
  return !!above && DRAWER_ROUTES.has(above.name);
}
/** The Arcade's portal opens straight onto Home, which therefore stays awake behind the street. A game over the street lets it sleep. */
function arcadeOverRoot(state: { routes: { name: string }[] }): boolean {
  return state.routes.length === 2 && state.routes[1].name === ScreenNames.Arcade;
}

/** Opened on a link: when Home starts drawing under that page, and for how long. */
const HOME_WARM_AFTER_MS = 1500;
const HOME_WARM_FOR_MS = 5000;

const SIGN_IN_KEY = '../screens/auth/SignInScreen#default';
const loadSignIn = () => require("../screens/auth/SignInScreen").default;
// Before sign-in's module loads, show just its background, not the grey sketch
// of a page, which read as an old login screen flashing first.
const SignInShell = () => <View className="flex-1 bg-theme-background" />;

/**
 * Your own photo and pinned communities, fetched once the app has settled:
 * after a fresh start your profile then opens with both in place instead of
 * a grey photo box, and a "Pin community" row that pushed the page down when
 * it arrived. Its own component, so a change to the account re-renders only
 * this, not the navigator.
 */
function WarmOwnProfile() {
  const user = useUser() as any;
  const avatar = user?.avatarImageUrl;
  const wallet = user?.walletAddress || user?.address || "";
  useEffect(() => {
    const uri = avatar ? getAvatarUrl(avatar, 96) : "";
    const timer = setTimeout(() => {
      if (uri && uri !== "default-avatar") warmFeedImage(uri);
      warmPinnedCommunities(wallet);
    }, 3000);
    return () => clearTimeout(timer);
  }, [avatar, wallet]);
  return null;
}

/**
 * Signed-in pages a link can open. Signed out they had no screen at all, so
 * riftn.com/app/wallet or a chat link did nothing: now Home comes up with the
 * sign-in page over it, and the page itself opens once they are in.
 */
const GUEST_LINKS = [
  ScreenNames.Dpay, ScreenNames.Notifications, ScreenNames.Chat, ScreenNames.LiveChat, ScreenNames.AccountSettings,
  ScreenNames.SavedPosts, ScreenNames.LiveStudio, ScreenNames.TvRequests, ScreenNames.Ads,
] as const;
const GUEST_LINK_OPTIONS = { animation: 'none', contentStyle: { backgroundColor: 'transparent' } } as const;
function SignInFirst() {
  useGateToHome(false);
  return null;
}

function AppNavigatorContent() {
  const reducedMotion = useReducedMotion();
  const { isSignedIn, needsUsername } = useAuthState();
  const isAuthed = isSignedIn && !needsUsername;
  useWarmScreens(isAuthed);

  // Guests: load the sign-in screen once the app has settled, so tapping
  // "Log in" draws the real screen on the slide's first frame.
  useEffect(() => {
    if (isAuthed) return;
    let task: { cancel: () => void } | null = null;
    const timer = setTimeout(() => {
      task = InteractionManager.runAfterInteractions(() => preloadDeferredScreen(SIGN_IN_KEY, loadSignIn));
    }, 3000);
    return () => { clearTimeout(timer); task?.cancel(); };
  }, [isAuthed]);
  // Opened on a shared link, Home waits frozen under that page and had never
  // drawn a post, so the first Back showed an empty page. Once the linked page
  // has had its start, Home gets a few seconds to draw itself.
  const homeShown = useRef(false);
  const [homeWarming, setHomeWarming] = useState(false);
  useEffect(() => {
    const start = setTimeout(() => { if (!homeShown.current) setHomeWarming(true); }, HOME_WARM_AFTER_MS);
    const stop = setTimeout(() => setHomeWarming(false), HOME_WARM_AFTER_MS + HOME_WARM_FOR_MS);
    return () => { clearTimeout(start); clearTimeout(stop); };
  }, []);
  const { isMinimal, isLight, skin } = useAppTheme();
  const overDrawerFill = isMinimal ? minimalPage(isLight) : isLight ? LIGHT_PAGE_FILL : skin ? skin.page : '#010305';

  return (
    <TabBarHideProvider>
      {isAuthed ? <WarmOwnProfile /> : null}
      <Stack.Navigator
        initialRouteName={ScreenNames.Root}
        layout={withFrontRoute}
        screenLayout={withPageLayout}
        screenListeners={MENU_TRIP_LISTENERS}
        screenOptions={({ route, navigation }) => ({
          headerShown: false,
          // App resources give this native transition the same centre
          // expansion as profiles, independent of the theme or JS workload.
          // iPhone keeps its sideways push, but short: its own is a
          // half-second slide, and a page that loads after its entrance
          // (deferredScreen) sat behind the grey sketch for all of it. That
          // push cannot be shortened, so this is the library's plain slide.
          // The edge swipe then has to drive the same slide
          // (animationMatchesGesture), or it would pop the page at once
          // instead of following the finger.
          animation: Platform.OS === 'android'
            // Under a profile that is still up: no entrance to see.
            ? reducedMotion || isProfileCovering() || isPuttingPageBack() ? 'none' : 'fade_from_bottom'
            : isPuttingPageBack() ? 'none' : reducedMotion ? 'default' : 'simple_push',
          animationDuration: IOS_PAGE_OPEN_MS,
          animationMatchesGesture: Platform.OS === 'ios' && !reducedMotion,
          // iPhone: a left-to-right swipe anywhere on a page goes back, not
          // only one starting on the screen's very edge. Pages that use a
          // sideways drag themselves (photo viewer, video scrubbing) turn it
          // off below and keep the edge swipe.
          fullScreenGestureEnabled: Platform.OS === 'ios',
          // An options object, but react-native-screens is compiled from
          // source with the app's JSX runtime and hands this to a View, so
          // System Light's colour pass DOES see it: a plain white turned into
          // ink and every transparent page on iPhone (no Android blur layer
          // over it) showed a black page under a white header. hsla() is the
          // pass's own output format, which it never turns around. A canvas
          // theme's live backdrop (ThemeBackdrop at the root) shows through
          // every screen, as on web; each page's own fill is the veil over it.
          contentStyle: { backgroundColor: isMinimal ? minimalPage(isLight) : skin ? 'transparent' : isLight ? LIGHT_PAGE_FILL : '#010305' },
          // iPhone: opened while a video, a live or sign-in is up, a page has to
          // go over that window. Left to itself it became a system card, with
          // round corners under the clock and grey where the scenery belongs.
          ...(Platform.OS === 'ios' && standsOverWindow(navigation.getState().routes, route.key)
            ? { presentation: 'transparentModal' as const, contentStyle: { backgroundColor: overDrawerFill } } : null),
          // A screen you have navigated away from keeps rendering otherwise —
          // this stack holds sixty-odd of them, so Home -> Profile -> Community
          // -> Post left four live at once, all re-rendering together on every
          // context change. freezeOnBlur suspends the blurred subtree's
          // rendering; native views and their playback are untouched.
          freezeOnBlur: true,
        })}
      >
      <Stack.Screen
        name={ScreenNames.Root}
        component={BottomTabNavigator}
        listeners={{ focus: () => { homeShown.current = true; } }}
        options={({ navigation }) => ({ freezeOnBlur: !homeWarming && !opensDrawerOverRoot(navigation.getState()) && !arcadeOverRoot(navigation.getState()) })}
      />

      <Stack.Group>
        <Stack.Screen
          name={ScreenNames.LiveAttendeeProfile}
          getComponent={() => deferredScreen('../screens/LiveAttendeeProfileScreen#default', () => require('../screens/LiveAttendeeProfileScreen').default)}
          options={{ gestureEnabled: false }}
        />
        <Stack.Screen name={ScreenNames.CreatorGallery} getComponent={() => deferredScreen('../screens/CreatorGalleryScreen#default', () => require('../screens/CreatorGalleryScreen').default)} />
        <Stack.Screen name={ScreenNames.Creator} getComponent={() => deferredScreen('../screens/CreatorScreen#default', () => require('../screens/CreatorScreen').default)} />
        <Stack.Screen name={ScreenNames.Maboroshi} getComponent={() => storefrontRoute(deferredScreen('../screens/MaboroshiScreen#default', () => require('../screens/MaboroshiScreen').default), "/creator/maboroshi")} />
        <Stack.Screen name={ScreenNames.CreatorRemake} getComponent={() => storefrontRoute(deferredScreen('../screens/MaboroshiScreen#default', () => require('../screens/MaboroshiScreen').default), "/creator/remake")} />
        <Stack.Screen name={ScreenNames.CreatorLearning} getComponent={() => deferredScreen('../screens/CreatorLearningScreen#default', () => require('../screens/CreatorLearningScreen').default)} />
        <Stack.Screen name={ScreenNames.CreatorStudio} getComponent={() => deferredScreen('../screens/AIChatScreen#CreatorStudioScreen', () => require('../screens/AIChatScreen').CreatorStudioScreen)} />
        {/* A shared flow is readable signed-out; your flows and copying sign in. */}
        <Stack.Screen name={ScreenNames.CreatorFlow} getComponent={() => deferredScreen('../screens/CreatorFlowScreen#default', () => require('../screens/CreatorFlowScreen').default)} />
        <Stack.Screen name={ScreenNames.CreatorFlowView} getComponent={() => deferredScreen('../screens/CreatorFlowViewScreen#default', () => require('../screens/CreatorFlowViewScreen').default)} />
        {/* No swipe-back: a horizontal drag on the page moves the selected layer. */}
        <Stack.Screen name={ScreenNames.MediaEditor} getComponent={() => deferredScreen('../screens/MediaEditorScreen#default', () => require('../screens/MediaEditorScreen').default)} options={{ gestureEnabled: false }} />
        <Stack.Screen name={ScreenNames.VideoRemix} getComponent={() => deferredScreen('../screens/VideoRemixScreen#default', () => require('../screens/VideoRemixScreen').default)} options={{ gestureEnabled: false }} />
        <Stack.Screen
          name={ScreenNames.Leaderboard}
          getComponent={() => deferredScreen('../screens/LeaderboardScreen#default', () => require("../screens/LeaderboardScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Planned}
          getComponent={() => deferredScreen('../screens/PlannedScreen#default', () => require("../screens/PlannedScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Feedback}
          getComponent={() => deferredScreen('../screens/FeedbackScreen#default', () => require("../screens/FeedbackScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Stats}
          getComponent={() => deferredScreen('../screens/StatsScreen#default', () => require("../screens/StatsScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Communities}
          getComponent={() => deferredScreen('../screens/CommunitiesScreen#default', () => require("../screens/CommunitiesScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Converter}
          getComponent={() => storefrontRoute(deferredScreen('../screens/BringContentScreen#QuickImport', () => require("../screens/BringContentScreen").QuickImport), "/converter")}
        />
        <Stack.Screen
          name={ScreenNames.Migrate}
          getComponent={() => tokenRoute(deferredScreen('../screens/BringContentScreen#FullMigration', () => require("../screens/BringContentScreen").FullMigration), "/migrate-youtube")}
        />
        <Stack.Screen
          name={ScreenNames.Glossary}
          getComponent={() => deferredScreen('../screens/GlossaryScreen#default', () => require("../screens/GlossaryScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.MyFiles}
          getComponent={() => deferredScreen('../screens/MyFilesScreen#default', () => require("../screens/MyFilesScreen").default)}
        />
        {/* Riftn Books: shelf, one book, the reader and publishing (riftn.com/app/books). */}
        <Stack.Screen
          name={ScreenNames.Books}
          getComponent={() => deferredScreen('../screens/BooksScreen#default', () => require("../screens/BooksScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Book}
          getComponent={() => deferredScreen('../screens/BookScreen#default', () => require("../screens/BookScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.BookReader}
          getComponent={() => deferredScreen('../screens/BookReaderScreen#default', () => require("../screens/BookReaderScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.BookPublish}
          getComponent={() => deferredScreen('../screens/BookPublishScreen#default', () => require("../screens/BookPublishScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Advertise}
          getComponent={() => storefrontRoute(deferredScreen('../screens/AdvertiseScreen#default', () => require('../screens/AdvertiseScreen').default), '/advertise')}
        />
        <Stack.Screen name={ScreenNames.Compare} getComponent={() => storefrontRoute(deferredScreen('../screens/CompareScreen#default', () => require('../screens/CompareScreen').default), "/compare")} />
        <Stack.Screen
          name={ScreenNames.Guide}
          getComponent={() => deferredScreen('../screens/GuideScreen#default', () => require("../screens/GuideScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Connect}
          getComponent={() => deferredScreen('../screens/ConnectScreen#default', () => require("../screens/ConnectScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.ConnectChatGPT}
          getComponent={() => deferredScreen('../screens/ConnectGuideScreen#default', () => require("../screens/ConnectGuideScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.ConnectClaude}
          getComponent={() => deferredScreen('../screens/ConnectGuideScreen#default', () => require("../screens/ConnectGuideScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.ConnectApproval}
          getComponent={() => deferredScreen('../screens/ConnectApprovalScreen#default', () => require("../screens/ConnectApprovalScreen").default)}
        />
        {/* Music opened from the menu: a page of its own, so Back returns to
            the menu like every other menu page. Home's Music tab is untouched. */}
        <Stack.Screen
          name={ScreenNames.Music}
          getComponent={() => deferredScreen('../screens/MusicScreen#default', () => require("../screens/MusicScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Arcade}
          getComponent={() => deferredScreen('../screens/ArcadeScreen#default', () => require("../screens/ArcadeScreen").default)}
        />
        {/* The player owns the whole screen — it hides the status bar and
            unlocks orientation for the duration. Its own entry rather than a
            mode of the grid, so the WebView is torn down on the way out
            instead of being kept alive behind a list. */}
        <Stack.Screen
          name={ScreenNames.ArcadeGame}
          getComponent={() => deferredScreen('../screens/ArcadeGameScreen#default', () => require("../screens/ArcadeGameScreen").default)}
        />
        {/* King's Gambit's online lobby, which becomes the live board once a
            match is up. Its own entry so /arcade/kings-gambit/online can open it. */}
        <Stack.Screen
          name={ScreenNames.ArcadeChessOnline}
          getComponent={() => deferredScreen('../screens/ArcadeChessOnlineScreen#default', () => require("../screens/ArcadeChessOnlineScreen").default)}
        />
        {/* Games with friends: correspondence chess and Okey 101 tables. */}
        <Stack.Screen
          name={ScreenNames.CorrespondenceChess}
          getComponent={() => deferredScreen('../screens/CorrespondenceChessScreen#default', () => require("../screens/CorrespondenceChessScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Okey}
          getComponent={() => deferredScreen('../screens/OkeyScreen#default', () => require("../screens/OkeyScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Poker}
          getComponent={() => deferredScreen('../screens/PokerScreen#default', () => require("../screens/PokerScreen").default)}
        />
        {/* SillyCoin: tap-to-mine idle game, coins sent between friends. */}
        <Stack.Screen
          name={ScreenNames.SillyCoin}
          getComponent={() => deferredScreen('../screens/SillyCoinScreen#default', () => require("../screens/SillyCoinScreen").default)}
        />
        {/* PlayCoins: the play-coin wallet, and one PlayCoin's game (played like SillyCoin). */}
        <Stack.Screen
          name={ScreenNames.PlayCoins}
          getComponent={() => deferredScreen('../screens/PlayCoinsScreen#default', () => require("../screens/PlayCoinsScreen").default)}
        />
        {/* Your week (Money > Earnings): tips, likes and views, counts only on iPhone. */}
        <Stack.Screen
          name={ScreenNames.MyWeek}
          getComponent={() => deferredScreen('../screens/MyWeekScreen#default', () => require("../screens/MyWeekScreen").default)}
        />
        {/* Fraction earnings (Fractions > Portfolio): every share of post earnings paid to holders. */}
        <Stack.Screen
          name={ScreenNames.FractionEarnings}
          getComponent={() => deferredScreen('../screens/FractionEarningsScreen#default', () => require("../screens/FractionEarningsScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.PlayCoin}
          getComponent={() => deferredScreen('../screens/PlayCoinScreen#default', () => require("../screens/PlayCoinScreen").default)}
        />
        {/* StreamWich: coins earned only by streaming, boosts, skins, pet snacks. */}
        <Stack.Screen
          name={ScreenNames.StreamWich}
          getComponent={() => deferredScreen('../screens/StreamWichScreen#default', () => require("../screens/StreamWichScreen").default)}
        />
        {/* Chestard: dice-drop arcade game, server-rolled dice and a top 10. */}
        <Stack.Screen
          name={ScreenNames.Chestard}
          getComponent={() => deferredScreen('../screens/ChestardScreen#default', () => require("../screens/ChestardScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Splurge}
          getComponent={() => deferredScreen('../screens/SplurgeScreen#default', () => require("../screens/SplurgeScreen").default)}
        />
        {/* Binary Metal: type text, hear it as a metal riff, save WAV or MP3. */}
        <Stack.Screen
          name={ScreenNames.BinaryMetal}
          getComponent={() => deferredScreen('../screens/BinaryMetalScreen#default', () => require("../screens/BinaryMetalScreen").default)}
        />
        {/* Your year on Riftn, private to you. */}
        <Stack.Screen
          name={ScreenNames.WrapUp}
          getComponent={() => deferredScreen('../screens/WrapUpScreen#default', () => require("../screens/WrapUpScreen").default)}
          options={{ animation: 'fade', contentStyle: { backgroundColor: '#000' } }}
        />
        {/* Gratitude pen pals: take turns saying what you are grateful for. */}
        <Stack.Screen
          name={ScreenNames.Gratitude}
          getComponent={() => deferredScreen('../screens/GratitudeScreen#default', () => require("../screens/GratitudeScreen").default)}
        />
        {/* Debates board: take a side, challenge someone, debate on a Stage. */}
        <Stack.Screen
          name={ScreenNames.Debates}
          getComponent={() => deferredScreen('../screens/DebatesScreen#default', () => require("../screens/DebatesScreen").default)}
        />
        {/* riftn.com/moderation: downvoted posts, bans and community ban appeals. */}
        <Stack.Screen
          name={ScreenNames.Moderation}
          getComponent={() => deferredScreen('../screens/ModerationScreen#default', () => require("../screens/ModerationScreen").default)}
        />
        {/* riftn.com/christmasjackpot: the Christmas Jackpot (countdown, tree, draw, proof). */}
        <Stack.Screen
          name={ScreenNames.Jackpot}
          getComponent={() => deferredScreen('../screens/JackpotScreen#default', () => require("../screens/JackpotScreen").default)}
        />
        {/* riftn.com/botcheck: does an X account's engagement look real? */}
        <Stack.Screen
          name={ScreenNames.BotCheck}
          getComponent={() => deferredScreen('../screens/BotCheckScreen#default', () => require("../screens/BotCheckScreen").default)}
        />
        {/* riftn.com/meet: swipe through new members and suggested people. */}
        <Stack.Screen
          name={ScreenNames.MeetPeople}
          getComponent={() => deferredScreen('../screens/MeetPeopleScreen#default', () => require("../screens/MeetPeopleScreen").default)}
        />
        {/* riftn.com/nftmarket: the trader desk (rankings, live tape, sweep). */}
        <Stack.Screen
          name={ScreenNames.NftMarketPro}
          getComponent={() => deferredScreen('../screens/NftMarketProScreen#default', () => require("../screens/NftMarketProScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Spend}
          getComponent={() => deferredScreen('../screens/SpendScreen#default', () => require("../screens/SpendScreen").default)}
        />
        {/* The mini app store and player. The player is its own entry, like the
            arcade's, so the WebView is torn down on the way out. MiniAppDev is
            the same screen in developer mode. */}
        <Stack.Screen
          name={ScreenNames.Apps}
          getComponent={() => storefrontRoute(deferredScreen('../screens/AppsScreen#default', () => require("../screens/AppsScreen").default), "/apps")}
        />
        <Stack.Screen
          name={ScreenNames.MiniApp}
          getComponent={() => storefrontRoute(deferredScreen('../screens/MiniAppScreen#default', () => require("../screens/MiniAppScreen").default), miniAppWebPath)}
        />
        <Stack.Screen
          name={ScreenNames.MiniAppDev}
          getComponent={() => storefrontRoute(deferredScreen('../screens/MiniAppScreen#default', () => require("../screens/MiniAppScreen").default), miniAppWebPath)}
        />
        <Stack.Screen
          name={ScreenNames.Events}
          getComponent={() => deferredScreen('../screens/EventsScreen#default', () => require("../screens/EventsScreen").default)}
        />
        {/* Discovery only. The live room and the create form stay modals, so a
            stage keeps running while you browse away from here. */}
        <Stack.Screen
          name={ScreenNames.Stages}
          getComponent={() => deferredScreen('../screens/StagesScreen#default', () => require("../screens/StagesScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.StageRecording}
          getComponent={() => deferredScreen('../screens/StageRecordingScreen#default', () => require("../screens/StageRecordingScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Careers}
          getComponent={() => deferredScreen('../screens/CareersScreen#default', () => require("../screens/CareersScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.CompanyCareers}
          getComponent={() => deferredScreen('../screens/CompanyCareersScreen#default', () => require("../screens/CompanyCareersScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Job}
          getComponent={() => deferredScreen('../screens/JobScreen#default', () => require("../screens/JobScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.PostJob}
          getComponent={() => deferredScreen('../screens/PostJobScreen#default', () => require("../screens/PostJobScreen").default)}
        />
        {/* Public: browsing is open, reviewing signs in. */}
        <Stack.Screen
          name={ScreenNames.Cinema}
          getComponent={() => deferredScreen('../screens/CinemaScreen#default', () => require("../screens/CinemaScreen").default)}
        />
        {/* Public: applying needs no account, same as the web form. */}
        <Stack.Screen
          name={ScreenNames.Creators}
          getComponent={() => deferredScreen('../screens/CreatorsScreen#default', () => require("../screens/CreatorsScreen").default)}
        />
        {/* Public: the network stats and the explainer are for everyone; the
            ledger panel asks for sign-in. */}
        <Stack.Screen
          name={ScreenNames.DePin}
          getComponent={() => storefrontRoute(deferredScreen('../screens/DePinScreen#default', () => require("../screens/DePinScreen").default), "/depin")}
        />
        {/* Launchpad: browsing is public; creating and trading sign in. The
            App Store build leaves all of it out (config/storefront). */}
        <Stack.Screen
          name={ScreenNames.Launchpad}
          getComponent={() => storefrontRoute(deferredScreen('../screens/LaunchpadScreen#default', () => require("../screens/LaunchpadScreen").default), "/app/launchpad")}
        />
        <Stack.Screen
          name={ScreenNames.LaunchpadCoin}
          getComponent={() => storefrontRoute(deferredScreen('../screens/LaunchpadCoinScreen#default', () => require("../screens/LaunchpadCoinScreen").default), (p) => `/app/launchpad/${encodeURIComponent(String(p?.mintId ?? ""))}`)}
        />
        <Stack.Screen
          name={ScreenNames.LaunchpadCreate}
          getComponent={() => storefrontRoute(deferredScreen('../screens/LaunchpadCreateScreen#default', () => require("../screens/LaunchpadCreateScreen").default), "/app/launchpad/create")}
        />
        <Stack.Screen
          name={ScreenNames.Premium}
          getComponent={() => storefrontRoute(deferredScreen('../screens/PremiumScreen#default', () => require("../screens/PremiumScreen").default), "/premium")}
        />
        <Stack.Screen
          name={ScreenNames.Pricing}
          getComponent={() => storefrontRoute(deferredScreen('../screens/PricingScreen#default', () => require("../screens/PricingScreen").default), "/pricing")}
        />
        <Stack.Screen
          name={ScreenNames.Governance}
          getComponent={() => storefrontRoute(deferredScreen('../screens/GovernanceScreen#default', () => require("../screens/GovernanceScreen").default), "/app/governance")}
        />
        {/* Public: reading a proposal's discussion is open, replying signs in. */}
        <Stack.Screen
          name={ScreenNames.GovernanceProposal}
          getComponent={() => storefrontRoute(deferredScreen('../screens/GovernanceProposalScreen#default', () => require("../screens/GovernanceProposalScreen").default), (p) => `/app/governance/${encodeURIComponent(String(p?.proposalId ?? ""))}`)}
        />
        {/* Read-only on iOS (DaoScreen hides contributing), so riftn.com/dao
            links that open the app land on the real page, not a dead end. */}
        <Stack.Screen
          name={ScreenNames.Dao}
          getComponent={() => deferredScreen('../screens/DaoScreen#default', () => require("../screens/DaoScreen").default)}
        />
        {/* Public: the ladder is worth reading before you hold a badge, which
            is the whole point of the screen. Not in the App Store build, where
            holding crypto may not unlock features (config/storefront). */}
        <Stack.Screen
          name={ScreenNames.SuperPowers}
          getComponent={() => deferredScreen('../screens/SuperPowersScreen#default', () => require("../screens/SuperPowersScreen").default)}
        />
        {/* Public: browsing is open, voting/submitting prompts sign-in. */}
        <Stack.Screen
          name={ScreenNames.FeatureRequests}
          getComponent={() => deferredScreen('../screens/FeatureRequestsScreen#default', () => require("../screens/FeatureRequestsScreen").default)}
        />
        {/* Marketplace is browsable signed-out; buying prompts sign-in. */}
        <Stack.Screen
          name={ScreenNames.Stores}
          getComponent={() => deferredScreen('../screens/StoresScreen#default', () => require("../screens/StoresScreen").default)}
        />
        {/* Handle marketplace — same posture: browse signed-out, buy signs in. */}
        <Stack.Screen
          name={ScreenNames.Usernames}
          getComponent={() => storefrontRoute(deferredScreen('../screens/UsernamesScreen#default', () => require("../screens/UsernamesScreen").default), (p) => (p?.handle ? `/usernames?handle=${encodeURIComponent(String(p?.handle ?? ""))}` : "/usernames"))}
        />
        {/* Fraction marketplace — same posture: browse signed-out, trading signs in. */}
        <Stack.Screen
          name={ScreenNames.Fractions}
          getComponent={() => storefrontRoute(deferredScreen('../screens/FractionsScreen#default', () => require("../screens/FractionsScreen").default), "/app/fractions")}
        />
        {/* NFT market (dehub.io/nfts) — browse signed-out; Android trades, iOS views. */}
        <Stack.Screen
          name={ScreenNames.NftMarket}
          getComponent={() => storefrontRoute(deferredScreen('../screens/NftMarketScreen#default', () => require("../screens/NftMarketScreen").default), "/nfts")}
        />
        {/* Account marketplace — whole accounts, same posture. */}
        <Stack.Screen
          name={ScreenNames.Accounts}
          getComponent={() => storefrontRoute(deferredScreen('../screens/AccountsScreen#default', () => require("../screens/AccountsScreen").default), (p) => (p?.handle ? `/accounts?handle=${encodeURIComponent(String(p?.handle ?? ""))}` : "/accounts"))}
        />
        {/* Creator packs: browsing and a shared pack link are open signed-out;
            adding to your picker or creating prompts sign-in. */}
        <Stack.Screen
          name={ScreenNames.Packs}
          getComponent={() => deferredScreen('../screens/PacksScreen#default', () => require("../screens/PacksScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Pack}
          getComponent={() => deferredScreen('../screens/PackScreen#default', () => require("../screens/PackScreen").default)}
        />
        {/* Builder: a lander that hands the request to the @assistant DM,
            where building happens; a shared app preview is public, like web's
            /builder/preview/:id. */}
        <Stack.Screen
          name={ScreenNames.Builder}
          getComponent={() => storefrontRoute(deferredScreen('../screens/BuilderScreen#default', () => require("../screens/BuilderScreen").default), "/app/builder")}
        />
        <Stack.Screen
          name={ScreenNames.BuilderPreview}
          getComponent={() => storefrontRoute(deferredScreen('../screens/BuilderPreviewScreen#default', () => require("../screens/BuilderPreviewScreen").default), "/app/builder")}
        />
        <Stack.Screen
          name={ScreenNames.StoreDetail}
          getComponent={() => storefrontRoute(deferredScreen('../screens/StoreDetailScreen#default', () => require("../screens/StoreDetailScreen").default), (p) => `/stores/${encodeURIComponent(String(p?.storeId ?? ""))}${p?.listing ? `?listing=${encodeURIComponent(String(p.listing))}` : ""}`)}
        />
        <Stack.Screen
          name={ScreenNames.ListingDetail}
          getComponent={() => storefrontRoute(deferredScreen('../screens/ListingDetailScreen#default', () => require("../screens/ListingDetailScreen").default), "/stores")}
        />
        {/* Bounties: browsing is open, posting/applying prompts sign-in
            (same as web, which lets you fill the form then gates on submit). */}
        <Stack.Screen
          name={ScreenNames.Top100}
          getComponent={() => deferredScreen('../screens/Top100Screen#default', () => require("../screens/Top100Screen").default)}
        />
        {/* AI agents: signed-out it explains itself and offers sign-in, as on web. */}
        <Stack.Screen
          name={ScreenNames.Agents}
          getComponent={() => deferredScreen('../screens/AgentsScreen#default', () => require("../screens/AgentsScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Prompt}
          getComponent={() => deferredScreen('../screens/PromptScreen#default', () => require("../screens/PromptScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.TV}
          getComponent={() => storefrontRoute(deferredScreen('../screens/TVScreen#default', () => require("../screens/TVScreen").default), "/tv")}
        />
        <Stack.Screen
          name={ScreenNames.Work}
          getComponent={() => storefrontRoute(deferredScreen('../screens/WorkScreen#default', () => require("../screens/WorkScreen").default), "/work")}
        />
        <Stack.Screen
          name={ScreenNames.WorkJobDetail}
          getComponent={() => storefrontRoute(deferredScreen('../screens/WorkJobDetailScreen#default', () => require("../screens/WorkJobDetailScreen").default), (p) => `/work/${encodeURIComponent(String(p?.jobId ?? ""))}`)}
        />
        <Stack.Screen
          name={ScreenNames.WorkPost}
          getComponent={() => storefrontRoute(deferredScreen('../screens/WorkPostScreen#default', () => require("../screens/WorkPostScreen").default), "/work/post")}
        />
        <Stack.Screen
          name={ScreenNames.WorkEdit}
          getComponent={() => storefrontRoute(deferredScreen('../screens/WorkEditScreen#default', () => require("../screens/WorkEditScreen").default), "/work")}
        />
        <Stack.Screen
          name={ScreenNames.WorkHistory}
          getComponent={() => storefrontRoute(deferredScreen('../screens/WorkHistoryScreen#default', () => require("../screens/WorkHistoryScreen").default), "/work/history")}
        />
        <Stack.Screen
          name={ScreenNames.WorkDisputes}
          getComponent={() => storefrontRoute(deferredScreen('../screens/WorkDisputesScreen#default', () => require("../screens/WorkDisputesScreen").default), "/work/disputes")}
        />
        <Stack.Screen
          name={ScreenNames.CommunityDetail}
          getComponent={() => deferredScreen(...COMMUNITY_DETAIL)}
        />
        <Stack.Screen
          name={ScreenNames.ListInvite}
          getComponent={() => deferredScreen('../screens/ListInviteScreen#default', () => require("../screens/ListInviteScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.CommunityInvite}
          getComponent={() => deferredScreen('../screens/CommunityInviteScreen#default', () => require("../screens/CommunityInviteScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Feed}
          getComponent={() => deferredScreen('../screens/FeedScreen#default', () => require("../screens/FeedScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.PostResolver}
          getComponent={() => deferredScreen(...POST_RESOLVER)}
          // Opened from a Moment: presented like the Moments viewer, so the
          // viewer stays under it (a plain page would be placed beneath it).
          options={({ route }) => (route.params as { fromStory?: boolean } | undefined)?.fromStory
            ? { presentation: 'transparentModal', contentStyle: { backgroundColor: overDrawerFill } }
            : {}}
        />
        {/* Same component under a second name — react-navigation allows one
            deep-link path per screen, and /newpost/:n needs its own. */}
        <Stack.Screen
          name={ScreenNames.PostResolverNewPost}
          getComponent={() => deferredScreen(...POST_RESOLVER)}
        />
        <Stack.Screen
          name={ScreenNames.PostResolverClip}
          getComponent={() => deferredScreen(...POST_RESOLVER)}
        />
        <Stack.Screen
          name={ScreenNames.FeedDetail}
          getComponent={() => deferredScreen(...FEED_DETAIL)}
          // One route per post, so opening a post from a post pushes a page
          // instead of swapping the open one's params.
          getId={({ params }) => feedDetailRouteId(params)}
          // Opened from the notification drawer: presented like the drawer, so
          // the drawer and the page behind it stay attached under the post. As a
          // plain card it detached them, and Back showed black for ~130ms while
          // they were put back. The page must paint its own solid fill here:
          // canvas themes leave pages transparent over their live backdrop,
          // and over the drawer that showed the notification list through
          // the post.
          options={({ route }) => {
            const { overDrawer, inPlace } = (route.params ?? {}) as { overDrawer?: boolean; inPlace?: boolean };
            return {
              ...(overDrawer ? { presentation: 'transparentModal', contentStyle: { backgroundColor: overDrawerFill } } : null),
              // It takes over from the page a link waited on, under the same
              // bars: an entrance showed those bars twice, a few points apart.
              ...(inPlace ? { animation: 'none' } : null),
            };
          }}
        />
        <Stack.Screen
          name={ScreenNames.PostInfo}
          getComponent={() => deferredScreen('../screens/PostInfoScreen#default', () => require("../screens/PostInfoScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Search}
          getComponent={() => deferredScreen(...SEARCH)}
        />
        <Stack.Screen
          name={ScreenNames.ImageViewer}
          getComponent={() => deferredScreen(...IMAGE_VIEWER)}
          // A photo the reader tapped is already decoded in the feed: open on
          // it at once with a short fade, not the page slide-up that held a
          // grey page sketch for the whole entrance.
          options={{ presentation: 'transparentModal', animation: 'fade', animationDuration: 150, gestureEnabled: false, fullScreenGestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <Stack.Screen
          name={ScreenNames.FullscreenVideo}
          // No loading sketch and no page slide: the screen draws over the page
          // it came from and grows the clip out of its own box.
          getComponent={() => require("../screens/FullscreenVideoScreen").default}
          options={{ presentation: 'transparentModal', animation: 'none', gestureEnabled: false, fullScreenGestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <Stack.Screen
          name={ScreenNames.ShortsViewer}
          layout={withSolidScreenBoundary}
          // One route per clip opened, so a tile tapped while the last viewer
          // is still leaving opens that tile, not the viewer being closed.
          getId={({ params }) => shortsViewerRouteId(params)}
          options={({ route }) => ({
            presentation: 'transparentModal',
            contentStyle: { backgroundColor: 'transparent' },
            // Under a profile that is still up: no entrance to see. Out of a
            // card: the screen grows the clip itself, then clears `from`.
            ...(isProfileCovering() || (route.params as any)?.from ? { animation: 'none' as const } : null),
          })}
          // The viewer already has the tapped clip and poster. Paint that seed
          // during entry instead of replacing loaded media with a route shell.
          getComponent={() => require("../screens/ShortsViewerScreen").default}
        />
        {/* The image feed is a drawer, not a page: it slides up under the
            screen you opened it from and leaves it visible above. The card
            itself therefore has to be transparent and must not animate — the
            sheet inside does all the moving. */}
        <Stack.Screen
          name={ScreenNames.ImageFeed}
          getComponent={() => require("../screens/ImageFeedScreen").default}
          layout={withSolidScreenBoundary}
          options={{
            presentation: 'transparentModal',
            contentStyle: { backgroundColor: 'transparent' },
            animation: 'none',
            gestureEnabled: false,
            fullScreenGestureEnabled: false,
          }}
        />
        {/* The Moments viewer (StoriesHost opens and closes it with the
            Moments store). A page over the app rather than a window above
            it: a post opened from a Moment goes on top of the viewer, and
            Back shows the viewer again at once, where it was left. */}
        <Stack.Screen
          name={ScreenNames.StoryViewer}
          component={StoryViewerRoute}
          layout={withSolidScreenBoundary}
          options={{
            presentation: 'transparentModal',
            animation: 'fade',
            animationDuration: 200,
            freezeOnBlur: false,
            gestureEnabled: false,
            fullScreenGestureEnabled: false,
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen
          name={ScreenNames.FollowList}
          getComponent={() => deferredScreen(...FOLLOW_LIST)}
        />
        <Stack.Screen
          name={ScreenNames.RemixList}
          getComponent={() => deferredScreen(...REMIX_LIST)}
        />
        <Stack.Screen
          name={ScreenNames.RemixReactions}
          getComponent={() => deferredScreen(...REMIX_LIST)}
        />
        <Stack.Screen
          name={ScreenNames.PostTest}
          getComponent={() => deferredScreen('../screens/PostTestScreen#default', () => require("../screens/PostTestScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.RepostQuoteList}
          getComponent={() => deferredScreen('../screens/RepostQuoteListScreen#default', () => require("../screens/RepostQuoteListScreen").default)}
        />
      </Stack.Group>

      <Stack.Group
        screenLayout={withSolidScreenBoundary}
        screenOptions={{
          presentation: 'modal',
          animation: 'slide_from_bottom',
          gestureDirection: 'vertical',
          gestureEnabled: true,
        }}
      >
        <Stack.Screen
          name={ScreenNames.VideoPlayer}
          getComponent={() => deferredScreen('../screens/VideoPlayerScreen#default', () => require("../screens/VideoPlayerScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.LiveViewer}
          // Match Shorts. An iOS page sheet exposes the previous screen above
          // rounded corners, even when the video fills its entire container.
          options={() => ({
            presentation: 'transparentModal',
            contentStyle: { backgroundColor: 'transparent' },
            ...(isProfileCovering() ? { animation: 'none' as const } : null),
          })}
          getComponent={getLiveViewerScreen}
        />
        <Stack.Screen
          name={ScreenNames.SignIn}
          getComponent={Platform.OS === 'android' ? loadSignIn : () => deferredScreen(SIGN_IN_KEY, loadSignIn, SignInShell)}
          options={Platform.OS === 'android'
            // Android: a sheet over the page, like the composer. Its native
            // modal has no drag-down, so the screen slides, follows a pull
            // and springs back by itself (hooks/useComposerSheet).
            ? { presentation: 'transparentModal', contentStyle: { backgroundColor: 'transparent' }, animation: 'none' }
            // Was a hand-drawn rgba(0,0,0,0.35) overlay fade under a slide-up
            // interpolator. A native modal presentation dims for itself.
            : { presentation: 'modal', animation: 'slide_from_bottom' }}
        />
      </Stack.Group>

      {/* navigationKey resets state when auth changes */}
      <Stack.Group
        navigationKey={isAuthed ? 'authed' : 'guest'}
        screenOptions={{
          headerShown: false,
        }}
      >
        {isAuthed ? (
          <>
            <Stack.Screen
              name={ScreenNames.Dpay}
              getComponent={() => deferredScreen('../screens/DpayScreen#default', () => require("../screens/DpayScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.Dex}
              getComponent={() => storefrontRoute(deferredScreen('../screens/DexScreen#default', () => require("../screens/DexScreen").default), "/dex")}
            />
            <Stack.Screen
              name={ScreenNames.DexPool}
              getComponent={() => storefrontRoute(deferredScreen('../screens/DexPoolScreen#default', () => require("../screens/DexPoolScreen").default), (p) => `/dex/${encodeURIComponent(String(p?.chain ?? ""))}/${encodeURIComponent(String(p?.address ?? ""))}`)}
            />
            <Stack.Screen
              name={ScreenNames.CommandCentre}
              getComponent={() => tokenRoute(deferredScreen('../screens/CommandCentreScreen#default', () => require("../screens/CommandCentreScreen").default), "/app/command-centre")}
            />
            <Stack.Screen
              name={ScreenNames.Ads}
              getComponent={() => storefrontRoute(deferredScreen('../screens/AdsScreen#default', () => require("../screens/AdsScreen").default), "/app/ads")}
            />
            {/* A drawer like the image feed's: the screen it opens from stays
                visible above the sheet, and the sheet does all the moving. */}
            <Stack.Screen
              name={ScreenNames.Notifications}
              layout={withSolidScreenBoundary}
              options={{
                freezeOnBlur: false,
                presentation: 'transparentModal',
                contentStyle: { backgroundColor: 'transparent' },
                animation: 'none',
              }}
              // No route shell: a page-sized placeholder would flash before the sheet.
              getComponent={() => require("../screens/NotificationScreen").default}
            />
            <Stack.Screen
              name={ScreenNames.NotificationSettings}
              getComponent={() => deferredScreen('../screens/NotificationSettingsScreen#default', () => require("../screens/NotificationSettingsScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.PrivacySettings}
              getComponent={() => deferredScreen('../screens/PrivacySettingsScreen#default', () => require("../screens/PrivacySettingsScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.Chat}
              // The thread handles horizontal drags in its message and media controls.
              // Keep back on the edge and give the interactive pop a solid theme fill.
              options={Platform.OS === 'ios' ? {
                fullScreenGestureEnabled: false,
                contentStyle: { backgroundColor: overDrawerFill },
              } : undefined}
              // The chat's own first render is ~0.3s: its header comes first
              // so the slide starts at the tap.
              getComponent={() => deferredScreen(...CHAT, ChatRouteShell, { shellFirst: true })}
            />
            <Stack.Screen
              name={ScreenNames.LiveChat}
              getComponent={() => deferredScreen(...LIVE_CHAT)}
            />
            <Stack.Screen
              name={ScreenNames.LiveChatInfo}
              getComponent={() => deferredScreen('../screens/LiveChatInfoScreen#default', () => require("../screens/LiveChatInfoScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.AccountSettings}
              getComponent={() => deferredScreen(...ACCOUNT_SETTINGS)}
            />
            <Stack.Screen
              name={ScreenNames.LiveStudio}
              getComponent={() => deferredScreen('../screens/LiveStudioScreen#default', () => require("../screens/LiveStudioScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.ActiveSessions}
              getComponent={() => deferredScreen('../screens/ActiveSessionsScreen#default', () => require("../screens/ActiveSessionsScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.TvRequests}
              getComponent={() => deferredScreen('../screens/TvRequestsScreen#default', () => require("../screens/TvRequestsScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.SignInTv}
              getComponent={() => deferredScreen('../screens/SignInTvScreen#default', () => require("../screens/SignInTvScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.YourVideos}
              getComponent={() => deferredScreen('../screens/YourVideosScreen#default', () => require("../screens/YourVideosScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.LikedVideos}
              getComponent={() => deferredScreen('../screens/LikedVideosScreen#default', () => require("../screens/LikedVideosScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.SavedPosts}
              getComponent={() => deferredScreen('../screens/SavedPostsScreen#default', () => require("../screens/SavedPostsScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.ChatMedia}
              getComponent={() => deferredScreen('../screens/ChatMediaScreen#default', () => require("../screens/ChatMediaScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.Earnings}
              getComponent={() => storefrontRoute(deferredScreen('../screens/EarningsScreen#default', () => require("../screens/EarningsScreen").default), "/app/command-centre")}
            />
            <Stack.Screen
              name={ScreenNames.Affiliate}
              getComponent={() => tokenRoute(deferredScreen('../screens/AffiliateScreen#default', () => require("../screens/AffiliateScreen").default), "/app/affiliate")}
            />
            <Stack.Screen
              name={ScreenNames.MyLibrary}
              getComponent={() => deferredScreen('../screens/MyLibraryScreen#default', () => require("../screens/MyLibraryScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.Profile}
              getComponent={() => deferredScreen(...PROFILE)}
            />
            <Stack.Screen
              name={ScreenNames.Upload}
              getComponent={getUploadScreen}
              layout={withSolidScreenBoundary}
              options={UPLOAD_OPTIONS}
            />
            <Stack.Screen
              name={ScreenNames.EditProfile}
              getComponent={() => deferredScreen('../screens/EditProfileScreen#default', () => require("../screens/EditProfileScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.Drafts}
              getComponent={() => deferredScreen('../screens/DraftsScreen#default', () => require("../screens/DraftsScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.UploadQueue}
              getComponent={() => deferredScreen('../screens/UploadQueueScreen#default', () => require("../screens/UploadQueueScreen").default)}
            />
            <Stack.Screen
              name={ScreenNames.LiveProducer}
              getComponent={getLiveProducerScreen}
              layout={withSolidScreenBoundary}
              options={{
                presentation: 'modal',
                animation: 'slide_from_bottom',
                gestureDirection: 'vertical',
                gestureEnabled: true,
              }}
            />
          </>
        ) : GUEST_LINKS.map((name) => (
          <Stack.Screen key={name} name={name} component={SignInFirst} options={GUEST_LINK_OPTIONS} />
        ))}
      </Stack.Group>
      </Stack.Navigator>
      <OverPages>
        <AppWideTabBar />
        <TeamSessionPill />
        <AppDrawerHost />
      </OverPages>
    </TabBarHideProvider>
  );
}

/**
 * Pages tell the menu when they are in place (it can fade away) and when a
 * swipe back from the page it opened starts or is let go (it comes up under
 * the finger, or goes again): see libs/returnTrip.
 */
// A page slide plus the moment after it. The theme's live scene (Horror,
// Cosmic, Winter's snow) holds its frame for that long, so the slide gets the
// whole frame budget; it carries on from where it stopped.
const PAGE_SLIDE_HOLD_MS = 700;

/** Says which page is in front as the stack brings it, for the app-wide bar. */
function FrontRoute({ name }: { name: string }) {
  useLayoutEffect(() => noteFrontRoute(name), [name]);
  return null;
}
const withFrontRoute = ({ state, children }: { state: Parameters<typeof frontRouteName>[0]; children: React.ReactNode }) => (
  <>
    <FrontRoute name={frontRouteName(state)} />
    {children}
  </>
);

const MENU_TRIP_LISTENERS = ({ route }: { route: { key: string } }) => ({
  transitionStart: (e: { data?: { closing?: boolean } }) => {
    holdThemeBackdrop(PAGE_SLIDE_HOLD_MS);
    // Coming back into view: it was only covered, by the photo picker or an
    // editor, and never left. A swipe that is let go says gestureCancel instead.
    if (!e?.data?.closing) { notePageBackCancelled(route.key); return; }
    if (!navigationRef.isReady()) return;
    notePageLeaving(route.key, navigationRef.getRootState() as any);
  },
  transitionEnd: (e: { data?: { closing?: boolean } }) => {
    if (!e?.data?.closing) notePageShown(route.key);
  },
  gestureCancel: () => notePageBackCancelled(route.key),
});

/**
 * Back from a page the menu (or the nav bar over Settings) opened goes back
 * there instead of Home: see libs/returnTrip.
 *
 * iPhone swipes back from anywhere on the page, so a small sideways drag
 * (chip rows, selecting text) starts a back swipe that is then let go. The
 * menu waits until the page is half way out, so such a drag never flashes it.
 * It used to wait 450 ms instead, and after a quick swipe Home stood there
 * first and the menu slid up over it.
 */
function useReturnTrips(openDrawer: () => void, closeDrawer: () => void) {
  const peeking = useRef(false);
  useEffect(() => subscribePageEvents((event) => {
    if (event.kind === "back-start") peeking.current = false;
    else if (event.kind === "back-half" && !peeking.current) {
      peeking.current = true;
      openDrawer();
    } else if (event.kind === "back-cancel") {
      // Let go before the menu showed: nothing to close.
      if (peeking.current) closeDrawer();
      else takePeekCancel();
      peeking.current = false;
    }
  }), [openDrawer, closeDrawer]);
  useEffect(() => {
    let settled: ReturnType<typeof setTimeout> | undefined;
    const goBackToOrigin = () => {
      if (!navigationRef.isReady()) return;
      const origin = onNavigationState(navigationRef.getRootState() as any);
      if (!origin) return;
      if (origin.kind === "menu") { openDrawer(); return; }
      setPuttingPageBack(true);
      clearTimeout(settled);
      settled = setTimeout(() => setPuttingPageBack(false), 400);
      (navigationRef.navigate as (name: string, params?: Record<string, unknown>) => void)(origin.name, origin.params);
    };
    const offAction = navigationRef.addListener("__unsafe_action__", (e: any) => {
      noteNavigationAction(e?.data?.action?.type, e?.data?.noop);
      // The "state" event comes after the screen has changed: Home stood there
      // first and the page then slid in over it. Right behind the Back itself
      // both changes reach the screen as one.
      if (!e?.data?.noop && mayPutPageBack(e?.data?.action?.type)) queueMicrotask(goBackToOrigin);
    });
    const offState = navigationRef.addListener("state", goBackToOrigin);
    return () => {
      offAction();
      offState();
      clearTimeout(settled);
      setPuttingPageBack(false);
    };
  }, [openDrawer]);
}

// The closed menu is built once the feed has had this long to itself.
const MENU_AFTER_LAUNCH_MS = 1200;

/**
 * The drawer reads its open state here, not in AppNavigatorContent: opening it
 * there re-rendered the whole stack navigator before the drawer could move.
 */
function AppDrawerHost() {
  const { drawerOpen, closeDrawer, openDrawer } = useDrawer();
  useReturnTrips(openDrawer, closeDrawer);
  // Closed, it stays mounted so a tap opens it at once. At launch it is a few
  // hundred parts nobody can see, so it comes after the first screen, or with
  // the tap when that is sooner.
  const launched = useAfterLaunch(MENU_AFTER_LAUNCH_MS);
  const wanted = useRef(false);
  if (drawerOpen || launched) wanted.current = true;
  const user = useUser();
  const account = (user?.walletAddress || user?.address)?.toLowerCase();
  if (!wanted.current) return null;
  return <AppDrawer key={account} visible={drawerOpen} onClose={closeDrawer} />;
}

export default function AppNavigator() {
  const { isSignedIn, needsUsername } = useAuthState();
  const { isBanned } = useBannedAccount();
  if (isSignedIn && !needsUsername && isBanned) {
    const BannedNavigator = require("./BannedNavigator").default;
    return <BannedNavigator />;
  }
  return (
    <DrawerProvider>
      <AppNavigatorContent />
    </DrawerProvider>
  );
}

