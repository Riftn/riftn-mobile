import React, { useCallback, useState, useSyncExternalStore } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import FloatingBottomTabBar from "./FloatingBottomTabBar";
import { withScreenBoundary } from "../components/common/ScreenErrorFallback";
import HomeScreen from "../screens/HomeScreen";
import { ScreenNames } from "./ScreenNames";
import type { BottomTabParamList, AppStackNavigationProp } from "./types";
import { useNavigation, type ScreenLayoutArgs } from "@react-navigation/native";
import AndroidTabScene from "../components/navigation/AndroidTabScene";
import { useAuthActions, useAuthState } from "../context/AuthContext";
import { TabBarHideProvider } from "../context/TabBarHideContext";
import { homeTabEvents } from "../libs/eventBus";
import { useEdgeToEdgeMedia, useStackUnderClock } from "../libs/edgeToEdgeMedia";
import { AboveButtons } from "../components/common/WindowEdges";
import { BehindButtonsContext } from "../context/BehindButtonsContext";
import { perfMark } from "../libs/perfTrace";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { setTabPeekAwake, SLIDING_TAB_BACK, subscribeTabPeekAwake, tabPeekAwake, tabPeekReveal } from "./tabPeek";

const Tab = createBottomTabNavigator<BottomTabParamList>();

/** Home fading in under a tab page being swiped back on iPhone (navigation/tabPeek). */
function HomePeekReveal({ children }: { children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: tabPeekReveal.value }));
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}

function withTabScreenBoundary(args: ScreenLayoutArgs<any, any, any, any>) {
  const scene = withScreenBoundary(args);
  if (Platform.OS === 'android') {
    // The tabs run on behind the system buttons. The assistant's typing box keeps off them.
    return (
      <AndroidTabScene>
        <BehindButtonsContext.Provider value>
          {args.route.name === ScreenNames.AIChat ? <AboveButtons>{scene}</AboveButtons> : scene}
        </BehindButtonsContext.Provider>
      </AndroidTabScene>
    );
  }
  return args.route.name === ScreenNames.Home ? <HomePeekReveal>{scene}</HomePeekReveal> : scene;
}

function BottomTabNavigator() {
  const navigation = useNavigation<AppStackNavigationProp<typeof ScreenNames.Root>>();
  const { isSignedIn, needsUsername } = useAuthState();
  const { requireAuth } = useAuthActions();
  const isAuthed = isSignedIn && !needsUsername;
  // iPhone: Home stays drawn (hidden, frozen) under every other tab, so the
  // swipe back to it only moves the page (navigation/tabPeek).
  // Android: Home stays attached under every other tab. The phone sizes a page
  // it has just put back one frame late, so a tap on Home showed an empty page
  // until the whole feed was laid out again.
  const [peekRouteKey, setPeekRouteKey] = useState<string | null>(null);
  // Scroller Home draws up behind the clock, past the top of the tabs.
  const openTop = useStackUnderClock();
  const peekAwake = useSyncExternalStore(subscribeTabPeekAwake, tabPeekAwake, tabPeekAwake);
  const screenListeners = useCallback(({ navigation: tabNav, route }: { navigation: any; route: { name: string; key: string } }) => ({
    focus: () => {
      if (Platform.OS === "android" && route.name === ScreenNames.Home) setPeekRouteKey(route.key);
      if (!SLIDING_TAB_BACK) return;
      if (route.name === ScreenNames.Home) {
        tabPeekReveal.value = 1;
        setTabPeekAwake(false);
        return;
      }
      tabPeekReveal.value = 0;
      setTabPeekAwake(false);
      const home = tabNav.getState?.()?.routes?.find((tab: { name: string }) => tab.name === ScreenNames.Home)?.key ?? null;
      setPeekRouteKey(home);
    },
  }), []);

  const renderTabBar = useCallback(
    (props: any) => <FloatingBottomTabBar {...props} />,
    [],
  );

  return (
    <Tab.Navigator
      tabBar={renderTabBar}
      screenLayout={withTabScreenBoundary}
      // Read by the patched tab view (patches/@react-navigation+bottom-tabs).
      // Given at all, the tab view uses the screen container that can draw a
      // page under the open one.
      {...((SLIDING_TAB_BACK || Platform.OS === "android" ? { peekRouteKey, peekAwake } : {}) as object)}
      {...((openTop ? { openTop } : {}) as object)}
      screenListeners={screenListeners}
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        // AndroidTabScene must receive focus events before hiding the old page.
        freezeOnBlur: Platform.OS !== "android",
        lazy: true,
      }}
    >
        {/* Home is the initial route, so it is imported statically — deferring
            it would only add a hop. Every other tab is attached with
            getComponent so its module (and its import graph) is evaluated on
            first navigation rather than at boot. `lazy: true` above only delays
            *rendering*; the modules were still parsed either way.

            The Upload tab never actually renders — its tabPress listener
            preventDefaults and pushes the modal Upload route instead — so
            without this the largest screen in the app was parsed on boot to
            display nothing. */}
        <Tab.Screen name={ScreenNames.Home} component={HomeScreen} />
        <Tab.Screen
          name={ScreenNames.DM}
          getComponent={() => require("../screens/DirectMessagesScreen").default}
        />
        <Tab.Screen
          name={ScreenNames.UploadTab}
          getComponent={() => require("../screens/UploadScreen").default}
          listeners={({ navigation: tabNav }) => ({
            tabPress: (e) => {
              perfMark("composer:open");
              e.preventDefault();
              // From the Live feed, + opens the composer ready to go live.
              const tabs = tabNav.getState();
              const onLiveFeed =
                tabs.routes[tabs.index]?.name === ScreenNames.Home && homeTabEvents.visibleTab() === "live";
              const openComposer = () => navigation.navigate(ScreenNames.Upload, onLiveFeed ? { live: true } : undefined);
              // Signed out: the same sign-in sheet a like or a follow opens.
              // After it the log-in lands on its arrival like any other, not
              // in the composer.
              if (!isAuthed) {
                requireAuth(() => {});
                return;
              }
              openComposer();
            },
          })}
        />
        <Tab.Screen
          name={ScreenNames.AIChat}
          getComponent={() => require("../screens/AIChatScreen").default}
        />
        <Tab.Screen
          name={ScreenNames.Explore}
          getComponent={() => require("../screens/SearchScreen").default}
        />
        {/* Your own profile, opened from the bar. Not one of the bar's buttons
            (the bar draws its own list), but a tab so it stays loaded: going
            back to it is instant instead of a fresh page that refetches. */}
        <Tab.Screen
          name={ScreenNames.ProfileTab}
          getComponent={() => require("../screens/ProfileScreen").default}
        />
    </Tab.Navigator>
  );
}

function BottomTabNavigatorWithDrawer() {
  // The tabs show through the Shorts viewer while it is dragged away, so they
  // must not jump up when the window goes edge to edge for it. On Android the
  // stack always runs the whole window (WholeWindow), and in the Scroller theme on iPhone.
  const underClock = useStackUnderClock();
  const edgeToEdge = useEdgeToEdgeMedia() || underClock || Platform.OS === 'android';
  const { top } = useSafeAreaInsets();
  return (
    <TabBarHideProvider>
      <View style={{ flex: 1, paddingTop: edgeToEdge ? top : 0 }}>
        <BottomTabNavigator />
      </View>
    </TabBarHideProvider>
  );
}

export default BottomTabNavigatorWithDrawer;
