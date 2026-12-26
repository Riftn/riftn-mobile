import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { useIsFocused } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { WITHHELD_GAMES } from "../../config/arcade-games";

const PAGE = "https://riftn.com/arcade/street";
const NIGHT = "#070912";
/** A connection too slow for the street gets the list instead. */
const PATIENCE_MS = 20_000;

interface Props {
  kids: boolean;
  /** Something is open over the street. */
  covered: boolean;
  onBack: () => void;
  onList: () => void;
  /** The street cannot run here: no 3D, no connection, or too slow. */
  onFailed: () => void;
  onGame: (id: string, href: string) => void;
  onPerson: (who: string) => void;
}

/** The Arcade as a street at night: riftn.com's own page, with games and people opened on this app's screens. */
export default function ArcadeStreet({ kids, covered, onBack, onList, onFailed, onGame, onPerson }: Props) {
  const { t, i18n } = useTranslation(), insets = useSafeAreaInsets(), focused = useIsFocused();
  const page = useRef<WebView>(null);
  const [ready, setReady] = useState(false), [attempt, setAttempt] = useState(0);
  const without = [...WITHHELD_GAMES, ...(kids ? ["square"] : [])].join(",");
  // Fixed when the screen opens: a new address would load the street again.
  const [address] = useState(() => `${PAGE}?top=${Math.round(insets.top)}&bottom=${Math.round(insets.bottom)}&without=${without}`);
  const failed = useRef(onFailed);
  failed.current = onFailed;

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => failed.current(), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [ready, attempt]);

  // Leaving a game puts you back outside its building.
  const showing = focused && !covered;
  useEffect(() => {
    if (showing) page.current?.injectJavaScript("window.dispatchEvent(new Event('arcade:outside'));true;");
  }, [showing]);

  const said = (message: string) => {
    if (message === "arcade:ready") setReady(true);
    else if (message === "arcade:list") { if (ready) onList(); else onFailed(); }
    else if (message === "arcade:back") onBack();
    else if (message.startsWith("arcade:game:")) {
      const [id, ...href] = message.slice("arcade:game:".length).split(":");
      onGame(id, href.join(":"));
    } else if (message.startsWith("arcade:person:")) onPerson(message.slice("arcade:person:".length));
  };

  return (
    <View style={styles.page}>
      {focused && <StatusBar barStyle="light-content" />}
      <WebView
        key={attempt}
        ref={page}
        source={{ uri: address }}
        style={styles.page}
        containerStyle={styles.page}
        injectedJavaScriptBeforeContentLoaded={`try{localStorage.setItem('user-preferred-language',${JSON.stringify(i18n.language || "en")})}catch(e){};true;`}
        domStorageEnabled
        onError={onFailed}
        onHttpError={onFailed}
        onContentProcessDidTerminate={() => { setReady(false); page.current?.reload(); }}
        onRenderProcessGone={() => { setReady(false); setAttempt((n) => n + 1); }}
        originWhitelist={["https://riftn.com"]}
        onShouldStartLoadWithRequest={({ url }) => url === address || url === "about:blank"}
        contentInsetAdjustmentBehavior="never"
        overScrollMode="never"
        bounces={false}
        scrollEnabled={false}
        setSupportMultipleWindows={false}
        onMessage={({ nativeEvent: { url, data: message } }) => {
          if (url.startsWith(PAGE) && typeof message === "string") said(message);
        }}
      />
      {!ready && (
        <View style={[StyleSheet.absoluteFill, styles.wait]}>
          <ActivityIndicator color="#ffffff" size="large" />
          <Pressable accessibilityRole="button" onPress={onBack} style={[styles.back, { top: insets.top }]}>
            <Text style={styles.backWord}>{t("stages.back")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: NIGHT },
  wait: { backgroundColor: NIGHT, alignItems: "center", justifyContent: "center" },
  back: { position: "absolute", start: 0, minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
  backWord: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
});
