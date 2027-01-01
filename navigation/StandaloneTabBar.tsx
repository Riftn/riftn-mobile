import { postingCommunity } from "../libs/posting-community";
import React, { useMemo } from "react";
import { Platform } from "react-native";
import { CommonActions } from "@react-navigation/native";
import FloatingBottomTabBar from "./FloatingBottomTabBar";
import { ScreenNames } from "./ScreenNames";
import { navigationRef } from "../App";
import { armReturnTrip } from "../libs/returnTrip";
import { useAuthActions, useAuthState } from "../context/AuthContext";
import { useRegisterOwnTabBar } from "../libs/tab-bar-presence";
import { useBehindButtons } from "../context/BehindButtonsContext";
import { clearForNavigationThen } from "../libs/clear-for-navigation";

const TAB_ROUTES = [
  ScreenNames.Home,
  ScreenNames.DM,
  ScreenNames.UploadTab,
  ScreenNames.AIChat,
  ScreenNames.Explore,
  ScreenNames.ProfileTab,
].map((name) => ({ key: name, name }));

/**
 * The home screen's bottom nav, for screens that live outside the tab
 * navigator (the profile pages sit on the root stack or in a modal above it).
 *
 * FloatingBottomTabBar only reads `state` and calls `navigation.emit` /
 * `navigation.navigate`, so this hands it a tab state with no tab focused and
 * routes its presses through the root navigator: a tab pops back to the tabs
 * already under this screen, + opens the composer the way the real + tab does,
 * and the scrolling items push their screen as usual.
 *
 * Hide-on-scroll comes from the nearest TabBarHideProvider, the same as on
 * home; wrap the screen in one and drive it with useTabBarScrollHide.
 */
const TAB_NAMES = new Set<string>([...TAB_ROUTES.map((r) => r.name), ScreenNames.ProfileTab, ScreenNames.Root]);

/**
 * A tab opened from a pushed page (Settings) pops that page away, so Back from
 * the tab used to land on Home. Remember the page so Back brings it back.
 */
function armReturnFromPage() {
  const route = navigationRef.getCurrentRoute();
  if (!route || TAB_NAMES.has(route.name)) return;
  armReturnTrip({ kind: "route", name: route.name, params: route.params as Record<string, unknown> | undefined }, route.key);
}

const StandaloneTabBar: React.FC<{ onBeforeNavigate?: () => void; appWide?: boolean; docked?: boolean; overKeys?: boolean; onScreen?: boolean; overViewer?: boolean }> = ({ onBeforeNavigate, overViewer = false, onScreen = true, appWide = false, docked = false, overKeys = false }) => {
  const { isSignedIn, needsUsername } = useAuthState();
  const { requireAuth } = useAuthActions();
  // A profile kept built after it closed is out of sight: counting its bar kept
  // the bar of the page underneath away for as long as it was kept.
  useRegisterOwnTabBar(!appWide && onScreen);
  const isAuthed = isSignedIn && !needsUsername;
  const behindButtons = useBehindButtons();

  const props = useMemo(() => {
    // On iPhone a page pushed from a presented viewer lands under it, so the
    // viewer closes first. Notifications are presented too and open on top.
    const push = (run: () => void) => overViewer && Platform.OS === "ios"
      ? clearForNavigationThen(navigationRef, run) : run();
    const go = (name: string, params?: Record<string, unknown>) => {
      if (!navigationRef.isReady()) return;
      onBeforeNavigate?.();
      if (name === ScreenNames.UploadTab) {
        const route = navigationRef.getCurrentRoute();
        if (appWide && route?.name === ScreenNames.FeatureRequests) {
          navigationRef.dispatch({ ...CommonActions.setParams({ composeRequest: true }), source: route.key });
          return;
        }
        const creatingBounty = route?.name.startsWith('Work');
        const target = (creatingBounty ? ScreenNames.WorkPost : ScreenNames.Upload) as never;
        // Signed out: the same sign-in sheet as everywhere else; the log-in
        // then lands on its arrival, not in the composer.
        if (!creatingBounty && !isAuthed) requireAuth(() => {});
        else {
          const community = creatingBounty ? undefined : postingCommunity();
          push(() => (community
            ? (navigationRef.navigate as (screen: string, params: Record<string, unknown>) => void)(target, { community })
            : navigationRef.navigate(target)));
        }
      } else if (name === ScreenNames.Profile && isAuthed) {
        armReturnFromPage();
        // Your profile is a kept-loaded tab; pop back to it rather than
        // pushing a fresh copy that loads from scratch.
        navigationRef.navigate({ name: ScreenNames.Root, params: { screen: ScreenNames.ProfileTab }, pop: true } as never);
      } else if (TAB_ROUTES.some((r) => r.name === name)) {
        if (name !== ScreenNames.Home) armReturnFromPage();
        navigationRef.navigate({ name: ScreenNames.Root, params: { screen: name, params }, pop: true } as never);
      } else {
        const open = () => (navigationRef.navigate as (screen: string, params?: Record<string, unknown>) => void)(name, params);
        if (name === ScreenNames.Notifications) open();
        else push(open);
      }
    };
    return {
      state: { index: -1, routes: TAB_ROUTES },
      navigation: { emit: () => ({ defaultPrevented: false }), navigate: go },
    };
  }, [appWide, isAuthed, onBeforeNavigate, overViewer, requireAuth]);

  // The bar is already on screen when this copy takes over: no entrance.
  return <FloatingBottomTabBar {...(props as any)} noEntrance docked={docked} overKeys={overKeys || appWide || behindButtons} />;
};

export default StandaloneTabBar;
