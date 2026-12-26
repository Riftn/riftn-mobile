import React, { useRef, useCallback } from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useAuthState } from "../context/AuthContext";
import { BetweenBars } from "../components/common/WindowEdges";
import { ScreenNames } from "./ScreenNames";
import type { RootStackParamList } from "./types";
import { createLogger } from "../libs/logger";
import { useLogoutNavigation } from "../hooks/useLogoutNavigation";

const log = createLogger("RootNavigator");
const Stack = createNativeStackNavigator<RootStackParamList>();

export default function RootNavigator() {
  const authState = useAuthState();
  const { isFirstTimeUser, needsUsername, isSignedIn } = authState;
  useLogoutNavigation(authState);
  const hasInitializedRef = useRef(false);

  // Determine initial route ONLY on first mount
  // After that, navigation is handled imperatively by screens
  const getInitialRoute = useCallback(() => {
    // First time users go to onboarding
    if (isFirstTimeUser) {
      return ScreenNames.Auth;
    }
    
    // Users who need to complete profile go to auth (SetProfile)
    if (needsUsername) {
      return ScreenNames.Auth;
    }
    
    // Everyone else starts at App (including signed-out returning users)
    return ScreenNames.App;
  }, [isFirstTimeUser, needsUsername]);

  // Only compute initial route once
  const initialRouteRef = useRef<string | null>(null);
  if (!hasInitializedRef.current) {
    initialRouteRef.current = getInitialRoute();
    hasInitializedRef.current = true;
    log.info("Initial route determined", { 
      route: initialRouteRef.current,
      isFirstTimeUser,
      needsUsername,
      isSignedIn 
    });
  }

  return (
    <Stack.Navigator
      initialRouteName={initialRouteRef.current as keyof RootStackParamList}
      // The app's own pages keep off the clock and the buttons one by one (MediaSteadyPage).
      screenLayout={({ route, children }) => route.name === ScreenNames.App ? children : <BetweenBars>{children}</BetweenBars>}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
        // Both stacks stay mounted by design (see below), so the one you are
        // not in would otherwise keep rendering for the whole session.
        freezeOnBlur: true,
        // Prevent gesture-based navigation between root stacks
        gestureEnabled: false,
        // Smooth fade transition between auth and app
        animation: 'fade',
      }}
    >
      {/* 
        Always render both stacks in the same order.
        This prevents React from unmounting/remounting when auth state changes.
        Navigation between stacks is handled imperatively by screens.
      */}
      <Stack.Screen name={ScreenNames.App} getComponent={() => require('./AppNavigator').default} />
      <Stack.Screen name={ScreenNames.Maintenance} getComponent={() => require('../screens/MaintenanceScreen').default} />
      {/* Lazy: a returning signed-in user never reaches this stack, but a
          static import still had Hermes evaluate all four auth screens — and
          the wallet SDKs they pull in — before the first frame. */}
      <Stack.Screen
        name={ScreenNames.Auth}
        getComponent={() => require("./AuthNavigator").default}
      />
    </Stack.Navigator>
  );
}
