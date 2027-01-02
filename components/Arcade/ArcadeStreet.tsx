import React, { useEffect, useRef, useState } from "react";
import { BackHandler, StatusBar, StyleSheet, View } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { WebView } from "react-native-webview";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { WITHHELD_GAMES } from "../../config/arcade-games";
import { useOwnEdgeSwipe } from "../../hooks/useSwipeBack";
import StreetWait, { STREET_NIGHT } from "./StreetWait";

const ORIGIN = "https://riftn.com";
const PAGE = `${ORIGIN}/arcade/street`;
// Android WebMessageListener reports the source origin. Older bridges send the page URL.
const fromStreet = (url: string) => url === ORIGIN || url === ORIGIN + "/" || url === PAGE || url.startsWith(PAGE + "?");
/** A connection too slow for the street gets the list instead. */
const PATIENCE_MS = 20_000;
/** How long after Android takes a finger off the street its back swipe can still arrive. */
const TAKEN_MS = 3000;

interface Props {
  kids: boolean;
  boardsOnly?: boolean;
  /** Something is open over the street. */
  covered: boolean;
  onBack: () => void;
  /** Through the big portal at the start of the street. */
  onHome: () => void;
  onBuild: () => void;
  onSubmit: () => void;
  onList: () => void;
  /** The street cannot run here: no 3D, no connection, or too slow. */
  onFailed: () => void;
  onGame: (id: string, href: string) => void;
  onPerson: (who: string) => void;
}

/** The Arcade as a street at night: riftn.com's own page, with games and people opened on this app's screens. */
export default function ArcadeStreet({ kids, boardsOnly, covered, onBack, onHome, onBuild, onSubmit, onList, onFailed, onGame, onPerson }: Props) {
  const { i18n } = useTranslation(), focused = useIsFocused(), insets = useSafeAreaInsets();
  const page = useRef<WebView>(null);
  const [ready, setReady] = useState(false), [lit, setLit] = useState(false), [attempt, setAttempt] = useState(0);
  const without = [...WITHHELD_GAMES, ...(kids ? ["square", "hq"] : [])].join(",");
  // Fixed when the screen opens: a new address would load the street again.
  // This screen already starts under the clock. Its controls stand just above the phone's own buttons or home line.
  const [address] = useState(() => `${PAGE}?top=0&bottom=${insets.bottom}&home=1&hq=1&opens=smashed,last-chad-standing&make=${kids ? 0 : 1}&without=${without}${boardsOnly ? "&boards=1" : ""}`);
  const [reading, setReading] = useState(false);
  const failed = useRef(onFailed);
  failed.current = onFailed;

  // A swipe looks round here, so it never leaves the page. The Back button and the portal do.
  const navigation = useNavigation<any>();
  useOwnEdgeSwipe();
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: false });
    return () => navigation.setOptions({ gestureEnabled: true });
  }, [navigation]);
  // Android's own edge swipe takes the finger away first, then says "back". The back button touches nothing here.
  const taken = useRef(0);

  useEffect(() => {
    // A real progress event gives the renderer one fresh deadline. Repeated
    // messages cannot keep a stalled page alive. Pause while off screen.
    if (ready || !focused || covered) return;
    const timer = setTimeout(() => failed.current(), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [ready, attempt, lit, focused, covered]);

  // Leaving a game puts you back outside its building.
  const showing = focused && !covered;
  useEffect(() => {
    if (!showing) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (reading) page.current?.injectJavaScript("window.dispatchEvent(new Event('arcade:boards-back'));true;");
      else if (boardsOnly) onBack();
      else return Date.now() - taken.current < TAKEN_MS;
      return true;
    });
    return () => sub.remove();
  }, [showing, reading, boardsOnly, onBack]);

  // A phone short of memory may end the page behind a game. It opens again when somebody is back, not under the game.
  const [dropped, setDropped] = useState(false);
  const ended = () => { setReading(false); setReady(false); setLit(false); setAttempt((n) => n + 1); setDropped(!showing); };
  useEffect(() => { if (showing) setDropped(false); }, [showing]);

  useEffect(() => {
    page.current?.injectJavaScript(showing
      ? "window.dispatchEvent(new Event('arcade:outside'));true;"
      : "window.dispatchEvent(new Event('arcade:covered'));window.dispatchEvent(new Event('blur'));true;");
  }, [showing, ready]);

  const said = (message: string) => {
    if (message === "arcade:boards:open") setReading(true);
    else if (message === "arcade:boards:closed") setReading(false);
    else if (message === "arcade:boards:ready" && boardsOnly) setReady(true);
    else if (message === "arcade:ready") {
      // Older versions of the page do not know the list shortcut.
      if (boardsOnly) onList();
      else setReady(true);
    }
    else if (message === "arcade:lights") setLit(true);
    else if (message === "arcade:list") { if (ready) onList(); else onFailed(); }
    else if (message === "arcade:back") onBack();
    else if (message === "arcade:home") onHome();
    else if (message === "arcade:build" && !kids && showing) onBuild();
    else if (message === "arcade:submit" && !kids && showing) onSubmit();
    else if (message.startsWith("arcade:game:")) {
      const [id, ...href] = message.slice("arcade:game:".length).split(":");
      onGame(id, href.join(":"));
    } else if (message.startsWith("arcade:person:")) onPerson(message.slice("arcade:person:".length));
  };

  return (
    <View style={styles.page} onTouchStart={() => { taken.current = 0; }} onTouchCancel={() => { taken.current = Date.now(); }}>
      {focused && <StatusBar barStyle="light-content" />}
      {!dropped && <WebView
        key={attempt}
        ref={page}
        source={{ uri: address }}
        style={styles.page}
        containerStyle={styles.page}
        injectedJavaScriptBeforeContentLoaded={`try{localStorage.setItem('user-preferred-language',${JSON.stringify(i18n.language || "en")})}catch(e){};true;`}
        domStorageEnabled
        onError={onFailed}
        onHttpError={onFailed}
        onContentProcessDidTerminate={ended}
        onRenderProcessGone={ended}
        originWhitelist={[ORIGIN]}
        onShouldStartLoadWithRequest={({ url }) => url === address || url === "about:blank"}
        contentInsetAdjustmentBehavior="never"
        overScrollMode="never"
        bounces={false}
        scrollEnabled={false}
        setSupportMultipleWindows={false}
        onMessage={({ nativeEvent: { url, data: message } }) => {
          if (typeof url === "string" && fromStreet(url) && typeof message === "string") said(message);
        }}
      />}
      {!ready && (
        <Animated.View exiting={FadeOut.duration(220)} style={StyleSheet.absoluteFill}>
          <StreetWait moonlight onBack={onBack} lit={lit} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: STREET_NIGHT } });
