import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { ScreenNames } from "./ScreenNames";
import type { AppStackParamList } from "./types";
import { deferredScreen } from "./deferredScreen";
import { storefrontRoute } from "../components/common/StorefrontGate";
import { withScreenBoundary } from "../components/common/ScreenErrorFallback";
import { DrawerProvider } from "../context/DrawerContext";
import { useAppTheme } from "../context/ThemeContext";
import { minimalPage } from "../theme/minimal";
import { LIGHT_PAGE_FILL } from "../theme/colors";

const Stack = createNativeStackNavigator<AppStackParamList>();

/**
 * The whole app for a banned account: its wallet, the ban appeal page and the
 * exchange its own coins trade on. No tab bar and no menu. A link, push or
 * saved screen from anywhere else is not in this stack, so it opens the wallet.
 */
export default function BannedNavigator() {
  const { isMinimal, isLight, skin } = useAppTheme();
  return (
    <DrawerProvider>
      <Stack.Navigator
        initialRouteName={ScreenNames.Dpay}
        screenLayout={withScreenBoundary}
        screenOptions={{
          headerShown: false,
          freezeOnBlur: true,
          contentStyle: { backgroundColor: isMinimal ? minimalPage(isLight) : skin ? "transparent" : isLight ? LIGHT_PAGE_FILL : "#010305" },
        }}
      >
        <Stack.Screen
          name={ScreenNames.Dpay}
          getComponent={() => deferredScreen('../screens/DpayScreen#default', () => require("../screens/DpayScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Moderation}
          getComponent={() => deferredScreen('../screens/ModerationScreen#default', () => require("../screens/ModerationScreen").default)}
        />
        <Stack.Screen
          name={ScreenNames.Dex}
          getComponent={() => storefrontRoute(deferredScreen('../screens/DexScreen#default', () => require("../screens/DexScreen").default), "/dex")}
        />
        <Stack.Screen
          name={ScreenNames.DexPool}
          getComponent={() => storefrontRoute(deferredScreen('../screens/DexPoolScreen#default', () => require("../screens/DexPoolScreen").default), (p) => `/dex/${encodeURIComponent(String(p?.chain ?? ""))}/${encodeURIComponent(String(p?.address ?? ""))}`)}
        />
      </Stack.Navigator>
    </DrawerProvider>
  );
}
