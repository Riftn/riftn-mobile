import React, { useEffect, useState } from "react";
import { View, StatusBar } from "react-native";
import * as FS from "expo-file-system/legacy";
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from "react-native-safe-area-context";
import { NavigationContext, NavigationRouteContext } from "@react-navigation/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import "./global.css";
import i18n from "./i18n";
import { setAppPref } from "./hooks/useAppPrefs";
import { AppThemeProvider, useAppTheme, useThemeRootStyle } from "./context/ThemeContext";
import { LIGHT_PAGE_FILL } from "./theme/colors";
import { FrostedBackdropProvider } from "./components/ui/FrostedBackdrop";
import { WholeWindow, BetweenBars } from "./components/common/WindowEdges";
import ThemeBackdrop from "./components/theme/ThemeBackdrop";
import { SceneVeil } from "./components/theme/SceneVeil";
import BeforeTv from "./screens/BeforeTv";
import AfterTv from "./screens/AfterTv";
import { ClientSource as BeforeFiles } from "./screens/BeforeFiles";
import { ClientSource as AfterFiles } from "./screens/AfterFiles";

const cases = [];
for (const theme of ["system", "system-light", "minimal-light", "winter"]) {
  for (const width of [360, 390]) {
    for (const revision of ["before", "after"]) {
      for (const [view, states] of [
        ["tv", ["entry", "checking", "invalid", "retry", "confirm", "long", "accept", "refuse"]],
        ["files", ["loading", "error", "docs", "root", "empty", "binary", "source"]],
      ] as const) {
        for (const state of states) {
          const label = [theme, width, revision, view, state].join("_");
          cases.push({ label, theme, width, revision, view, state });
        }
      }
    }
  }
}

const client = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
const navigation = {
  getState: () => ({ index: 1, type: "stack", routes: [{ name: "Settings" }, { name: "SignInTv" }] }),
  addListener: () => () => {}, canGoBack: () => true, isFocused: () => true, goBack() {},
};
const scene = <><ThemeBackdrop /><SceneVeil /></>;
const ready = FS.documentDirectory + "ready.txt";
const next = FS.documentDirectory + "next.txt";
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function Walk() {
  const { themeChoice, isLight, isMinimal, skin } = useAppTheme();
  const vars = useThemeRootStyle();
  const [index, setIndex] = useState(0);
  const sample = cases[index];
  useEffect(() => {
    if (!sample) {
      void FS.writeAsStringAsync(ready, "done");
      return;
    }
    if (themeChoice !== sample.theme) {
      setAppPref("theme", sample.theme);
      return;
    }
    let stopped = false;
    async function visit() {
      await wait(index === 0 || sample.state === "entry" ? 2300 : 1250);
      if (stopped) return;
      await FS.writeAsStringAsync(ready, sample.label);
      for (let tick = 0; tick < 300 && !stopped; tick++) {
        if (await FS.readAsStringAsync(next).catch(() => "") === sample.label) {
          if (!stopped) setIndex(index + 1);
          return;
        }
        await wait(100);
      }
    }
    void visit();
    return () => { stopped = true; };
  }, [sample, themeChoice, index]);
  if (!sample || themeChoice !== sample.theme) return null;
  globalThis.__sample = sample;
  const { width, view, state, revision, label } = sample;
  const Tv = revision === "before" ? BeforeTv : AfterTv;
  const Files = revision === "before" ? BeforeFiles : AfterFiles;
  const route = { key: label, name: "SignInTv", params: { code: state === "entry" ? "" : "ABCD1234" } };
  const backgroundColor = isLight ? LIGHT_PAGE_FILL : isMinimal ? "#000" : skin?.page || "#010305";
  return (
    <GestureHandlerRootView style={[{ flex: 1, backgroundColor }, vars]}>
      <StatusBar barStyle={isLight ? "dark-content" : "light-content"} />
      <FrostedBackdropProvider backdrop={scene}>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <NavigationContext.Provider value={navigation as any}>
            <NavigationRouteContext.Provider value={route}>
              <View key={label} style={[{ flex: 1, width, alignSelf: "center" }, vars]}>
                <SafeAreaView style={{ flex: 1 }}>
                  <WholeWindow>
                    <BetweenBars>{view === "tv" ? <Tv /> : <Files close={() => {}} />}</BetweenBars>
                  </WholeWindow>
                </SafeAreaView>
              </View>
            </NavigationRouteContext.Provider>
          </NavigationContext.Provider>
        </SafeAreaProvider>
      </FrostedBackdropProvider>
    </GestureHandlerRootView>
  );
}

export default function VisualCheck() {
  return (
    <QueryClientProvider client={client}>
      <AppThemeProvider>
        <I18nextProvider i18n={i18n}><Walk /></I18nextProvider>
      </AppThemeProvider>
    </QueryClientProvider>
  );
}
