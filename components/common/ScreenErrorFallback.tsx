import React, { FC, ReactNode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Dimensions, View, Text, Pressable, Platform, type LayoutChangeEvent } from "react-native";
import { useIsFocused, useNavigation, type ScreenLayoutArgs } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import ErrorBoundary from "../ErrorBoundary";
import { restartApp } from "../../libs/crashRecovery";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useAppTheme, useThemeRootStyle } from "../../context/ThemeContext";
import SwipeBackBoundary from './SwipeBackBoundary';
import { returnTargetKey, subscribeReturnTrip } from '../../libs/returnTrip';
import { SheetTopContext } from "../../libs/sheet-top";
import MediaSteadyPage from "./MediaSteadyPage";
import HeldPagePlaceholder, { HeldPage } from "./HeldPage";
import { isSwitchingTheme } from "../../libs/themeSwitching";
import { notePagePresentation, pageCaughtUp, pageCover, waitForCatchUp, type Cover, type PageNavigation } from "../../libs/themeCatchUp";

/**
 * What a screen shows when it throws, instead of taking the navigator with it.
 *
 * Every screen in the app is wrapped in one of these (see `screenLayout` in
 * AppNavigator and BottomTabNavigator). A render fault in one screen used to
 * climb to the boundary above NavigationContainer, which unmounted the whole
 * navigator — every tab, every stacked screen, the mini players — and offered
 * a "Try Again" that re-rendered the same fault. Now the fault stops at the
 * screen, the rest of the app keeps running, and the person can go back to
 * where they were.
 */

interface FallbackProps {
  retry: () => void;
}

const Action: FC<{ label: string; onPress: () => void; primary?: boolean }> = ({
  label,
  onPress,
  primary,
}) => (
  <Pressable
    onPress={onPress}
    className={
      primary
        ? "h-11 px-6 rounded-xl bg-white items-center justify-center"
        : "h-11 px-6 rounded-xl bg-zinc-800 items-center justify-center"
    }
    accessibilityRole="button"
  >
    <Text className={primary ? "text-black font-semibold" : "text-white font-semibold"}>
      {label}
    </Text>
  </Pressable>
);

export const ScreenErrorFallback: FC<FallbackProps> = ({ retry }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [restarting, setRestarting] = useState(false);

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    // Nothing behind this screen: the initial route itself failed. Home is the
    // one place guaranteed to exist.
    navigation.navigate(ScreenNames.Root as never);
  }, [navigation]);

  const restart = useCallback(() => {
    setRestarting(true);
    void restartApp("user", "", { userInitiated: true }).then((ok) => {
      if (!ok) setRestarting(false);
    });
  }, []);

  return (
    <View className="flex-1 bg-theme-background items-center justify-center px-8">
      <View className="rounded-2xl bg-zinc-900 p-6 mb-4">
        <Ionicons name="alert-circle-outline" size={48} color="#a1a1aa" />
      </View>
      <Text className="text-white text-xl font-bold text-center mb-2">
        {t("common.somethingWentWrong")}
      </Text>
      <Text className="text-zinc-400 text-base text-center mb-6">
        {t("common.screenProblem")}
      </Text>
      <View className="flex-row gap-3 mb-3">
        <Action label={t("common.tryAgain")} onPress={retry} primary />
        <Action label={t("common.goBack")} onPress={goBack} />
      </View>
      <Pressable onPress={restart} disabled={restarting} accessibilityRole="button">
        <Text className="text-zinc-500 text-sm underline">{t("common.restartApp")}</Text>
      </Pressable>
    </View>
  );
};

const FILL = { flex: 1 } as const;

interface ScreenErrorBoundaryProps {
  name: string;
  children: ReactNode;
  /** Where the page sits, so one hidden behind another can wait out a theme switch. */
  navigation?: PageNavigation;
  routeKey?: string;
  presentation?: string;
}

/**
 * Whether this page is sitting out a theme switch because another page hides
 * it (libs/themeCatchUp). Decided in the same render that brings the new
 * theme, before anything of the page is drawn in it.
 */
function useHeldForTheme(look: string, holds: boolean, { navigation, routeKey, presentation }: Pick<ScreenErrorBoundaryProps, "navigation" | "routeKey" | "presentation">): Cover {
  // Between a dark and a light look the colour pass (libs/jsx/tone.js) draws
  // the views around the pages as other components, so the navigators and every
  // page in them start again. A page that starts hidden in the middle of a
  // switch waits like one that was already here.
  const [page, setPage] = useState<{ look: string; held: Cover }>(() => ({
    look, held: holds && isSwitchingTheme() ? pageCover(navigation, routeKey) : "none",
  }));
  let current = page;
  if (page.look !== look) {
    // Still held from the last switch stays held, whatever covers it now.
    current = { look, held: page.held !== "none" || !holds ? page.held : pageCover(navigation, routeKey) };
    setPage(current);
  }
  const { held } = current;
  const waited = useRef(false);
  useEffect(() => (routeKey ? notePagePresentation(routeKey, presentation) : undefined), [routeKey, presentation]);
  useEffect(() => {
    if (held === "none") {
      if (waited.current) pageCaughtUp();
      waited.current = false;
      return;
    }
    waited.current = true;
    const turn = waitForCatchUp(held, () => setPage((was) => ({ ...was, held: "none" })));
    // Someone on the way back to it: build it now.
    const off = navigation?.addListener("focus", turn.now);
    return () => { off?.(); turn.leave(); };
  }, [held, navigation]);
  return held;
}

/** One boundary per screen, named so the log row says which screen fell over. */
export const ScreenErrorBoundary: FC<ScreenErrorBoundaryProps> = ({ name, children, navigation, routeKey, presentation }) => {
  const { theme, themeChoice, isLight } = useAppTheme();
  const held = useHeldForTheme(themeChoice, name !== ScreenNames.Root, { navigation, routeKey, presentation });
  // The theme's colour variables again, on every screen. The root view carries
  // them too, but on iPhone the screens did not pick them up: System Light
  // showed a black page with white text under light icons. Same keys in every
  // theme, so a switch only changes values and never remounts the screen.
  const themeVars = useThemeRootStyle();
  // One style per set of variables, never one per render. The styling library
  // compares this prop by identity: a new array each time read as new
  // variables, and every styled view on the screen drew again. This renders
  // on every navigation, for every screen still mounted, so on iPhone each
  // tab switch or Back redrew whole pages (some two thousand views for Home
  // alone) before anything could move.
  const style = useMemo(() => (Platform.OS === "ios" ? [FILL, themeVars] : FILL), [themeVars]);
  return (
    <HeldPage held={held !== "none"} placeholder={held !== "none" ? <HeldPagePlaceholder name={name} tab={navigation?.getState()?.type === "tab"} /> : null}>
    <ErrorBoundary
      // Repaint screen content without replacing native navigation route keys.
      // Root owns the tab navigator; each tab has its own themed boundary.
      // System Light shares System's theme name, and its colour pass runs as
      // elements are created, so memoised parts only pick it up on a remount.
      key={name === ScreenNames.Root ? name : `${name}:${theme}${isLight ? ':light' : ''}`}
      scope={`screen:${name}`}
      renderFallback={(retry) => <ScreenErrorFallback retry={retry} />}
    >
      {/* iPhone only, and the dark values there under System Light too
          (useThemeRootStyle): the colour pass turns them light on both
          platforms, so light values were turned around a second time. */}
      <View style={style}>{children}</View>
    </ErrorBoundary>
    </HeldPage>
  );
};

/**
 * The `screenLayout` both navigators pass: every screen renders inside its own
 * boundary. Module-level so its identity never changes between renders — a
 * fresh function per render would remount every screen.
 */
const IOS_SHEETS = new Set(["modal", "formSheet", "pageSheet"]);

/**
 * An iPhone native modal sheet runs from a little under the status bar to the
 * bottom of the screen, so its top is the screen's height less its own.
 * Composers inside it read this to put themselves in the keyboard's
 * coordinates (hooks/useComposerKeyboard).
 */
function SheetFrame({ children }: { children: ReactNode }) {
  const [top, setTop] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const screen = Dimensions.get("screen")?.height ?? 0;
    const next = Math.max(0, Math.round(screen - event.nativeEvent.layout.height));
    setTop((prev) => (prev === next ? prev : next));
  }, []);
  return (
    <SheetTopContext.Provider value={top}>
      <View style={{ flex: 1 }} collapsable={false} onLayout={onLayout}>{children}</View>
    </SheetTopContext.Provider>
  );
}

export function withScreenBoundary({ route, navigation, options, children }: ScreenLayoutArgs<any, any, any, any>) {
  // These screens register their own guarded close (save/discard/end broadcast).
  const guarded = [ScreenNames.MediaEditor, ScreenNames.VideoRemix, ScreenNames.Upload, ScreenNames.UploadTab, ScreenNames.LiveProducer].includes(route.name);
  const state = navigation.getState();
  const canPop = state.type === 'stack' && state.index > 0;
  // The photo drawer owns its exit, and the profile tab has no stack gesture.
  const photoSurface = route.name === ScreenNames.ImageFeed || route.name === ScreenNames.ProfileTab;
  // The Editor turns the iPhone stack swipe off (it would drop unsaved work);
  // its own guarded close takes the edge swipe instead, as on Android.
  const editorSurface = route.name === ScreenNames.MediaEditor;
  // Notifications is a sheet over the page, so iPhone gives it no swipe back.
  const sheetSurface = route.name === ScreenNames.Notifications;
  const page = (
    <ScreenErrorBoundary name={String(route.name)} navigation={navigation as unknown as PageNavigation} routeKey={route.key} presentation={(options as any)?.presentation}>
      {children}
    </ScreenErrorBoundary>
  );
  const body = Platform.OS === "ios" && !Platform.isPad && IOS_SHEETS.has((options as any)?.presentation)
    ? <SheetFrame>{page}</SheetFrame>
    : page;
  // A tab has no stack to swipe back through, except one the menu or the nav
  // bar over Settings just opened: Back there returns to where it came from.
  if (state.type === 'tab') {
    // Every tab but Home can swipe back to Home (the tabs' back), as Messages
    // and Explore show the arrow; Home's own edge swipe opens the menu. Your
    // own profile too: its swipe used to do nothing unless the menu opened it.
    const backToHome = route.name !== ScreenNames.Home && (!photoSurface || Platform.OS === "ios") && navigation.canGoBack();
    const homeKey = state.routes.find((tab) => tab.name === ScreenNames.Home)?.key ?? null;
    return <TabSwipeBack routeKey={route.key} navigation={navigation} photoSurface={photoSurface} backToHome={backToHome} homeKey={route.name === ScreenNames.Home ? null : homeKey}>{body}</TabSwipeBack>;
  }
  return <SwipeBackBoundary
    isFocused={() => navigation.isFocused()}
    onBack={!guarded && canPop ? () => navigation.goBack() : undefined}
    allowIOS={photoSurface || editorSurface || sheetSurface}
    protectSideways={photoSurface || editorSurface}
><MediaSteadyPage name={String(route.name)} routeKey={route.key} presentation={(options as any)?.presentation} navigation={navigation}>{body}</MediaSteadyPage></SwipeBackBoundary>;
}

function TabSwipeBack({ routeKey, navigation, photoSurface, backToHome, homeKey, children }: {
  routeKey: string;
  navigation: { isFocused: () => boolean; goBack: () => void };
  photoSurface: boolean;
  backToHome: boolean;
  homeKey: string | null;
  children: ReactNode;
}) {
  const target = useSyncExternalStore(subscribeReturnTrip, returnTargetKey, returnTargetKey);
  const returnTrip = target === routeKey;
  const armed = returnTrip || backToHome;
  const focused = useIsFocused();
  // iPhone: back to Home drags the page off with Home already under it, as a
  // pushed page does (navigation/tabPeek). A trip back to the menu or another
  // page keeps the release-to-go-back swipe (what is under it is not Home).
  const slide = SLIDING_TAB_BACK && homeKey != null;
  return <SwipeBackBoundary
    isFocused={() => navigation.isFocused()}
    onBack={armed ? () => navigation.goBack() : undefined}
    allowIOS={photoSurface || armed}
    protectSideways
    slide={slide}
    peekKey={slide && backToHome && !returnTrip ? homeKey : null}
    focused={focused}
  >{children}</SwipeBackBoundary>;
}

// Same as navigation/tabPeek (not imported: that module loads reanimated).
const SLIDING_TAB_BACK = Platform.OS === "ios" && !Platform.isPad;

// Plain JS shared with the JSX runtime (libs/jsx/surface.js).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { SolidSurfaceScope } = require("../../libs/jsx/surface") as {
  SolidSurfaceScope: React.FC<{ children: React.ReactNode }>;
};

/**
 * withScreenBoundary for a screen presented over another (a modal or a
 * drawer). It floats over that screen rather than the theme backdrop, so a
 * canvas theme keeps its page fills solid instead of veiled.
 */
export function withSolidScreenBoundary(args: ScreenLayoutArgs<any, any, any, any>) {
  return <SolidSurfaceScope>{withScreenBoundary(args)}</SolidSurfaceScope>;
}

export default ScreenErrorBoundary;
