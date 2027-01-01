import React, { useEffect, useRef, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import Animated, { FadeOut } from "react-native-reanimated";
import { WebView } from "react-native-webview";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuthState } from "../../context/AuthContext";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { useSquareNow } from "../../hooks/useSquareNow";
import { ensureAiConsent, hasAiConsent } from "../../libs/ai-consent";
import { getAuthToken } from "../../libs/auth.utils";
import { autoTranslateEnabled, setAutoTranslateEnabled } from "../../libs/auto-translate-setting";
import { formatCount } from "../../libs/format-count";
import { isKidsModeLocked } from "../../libs/kids-mode-lock";
import { getReadLanguages } from "../../libs/read-languages";
import { KeepDarkScope } from "../../libs/jsx/tone";
import StreetWait from "../Arcade/StreetWait";
import { KitButton, ScenePane, useFlatPage } from "../page/PageKit";
import DarkPageModal from "../ui/DarkPageModal";
import LoadErrorState from "../ui/LoadErrorState";

const PAGE = "https://riftn.com/square?app=1";
const DOOR = "https://riftn.com/square/door.webp";
const NIGHT = "#0a1126";
/** The square has its own way out. If it never says it is there, stop covering it. */
const PATIENCE_MS = 12_000;

/** What the page may translate, and whether it does so by itself. The choice is kept here, in the app. */
const translating = () => `window.riftnTranslate=${JSON.stringify({ allowed: hasAiConsent(), on: autoTranslateEnabled() })};`;

/** The square itself: the web page in a full screen, over whichever screen opened it. */
export function SquareWorld({ onLeave }: { onLeave: () => void }) {
  const { t, i18n } = useTranslation(), insets = useSafeAreaInsets();
  const { isSignedIn } = useAuthState(), signIn = useOpenSignIn();
  const [here, setHere] = useState(false), page = useRef<WebView>(null);
  const [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const leave = () => { setHere(false); onLeave(); };
  const lost = () => { setHere(false); setFailed(true); };
  const retry = () => { setFailed(false); setAttempt((n) => n + 1); };
  useEffect(() => {
    if (here || failed) return;
    const timer = setTimeout(() => setHere(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [here, failed, attempt]);
  // Told before the page starts, so that it opens in the language of the app.
  const [start] = useState(() => `try{localStorage.setItem('user-preferred-language',${JSON.stringify(i18n.language || "en")});localStorage.setItem('riftn.translate.readLanguages',${JSON.stringify(JSON.stringify(getReadLanguages()))})}catch(e){};${translating()}true;`);
  const translate = async (on: boolean) => {
    if (!on || (await ensureAiConsent())) setAutoTranslateEnabled(on);
    page.current?.injectJavaScript(`${translating()}dispatchEvent(new Event('riftn-translate'));true;`);
  };
  const said = (message: string) => {
    setHere(true);
    if (message === "hq:exit") leave();
    else if (message === "hq:signin") { leave(); signIn(); }
    // The square uses this account. Only the square's own page is answered.
    else if (message === "hq:token") {
      void (isSignedIn ? getAuthToken() : Promise.resolve(null)).then((token) =>
        page.current?.postMessage(JSON.stringify({ type: "hq:auth", token: token || "" })));
    } else if (message === "square:translate:on" || message === "square:translate:off") {
      void translate(message.endsWith("on"));
    } else if (message.startsWith("square:share:https://riftn.com/square")) {
      void Share.share({ message: message.slice("square:share:".length) }).catch(() => undefined);
    }
  };
  // The page fills the glass, but the phone's own page reader reports no clock or
  // home line to it, so its top bar sat under the clock. Hand it the real sizes.
  const edges = `(function(){var s=document.getElementById('app-edges')||document.head.appendChild(document.createElement('style'));s.id='app-edges';s.textContent='.square{--top:${Math.max(12, Math.round(insets.top) + 4)}px!important;--base:${Math.max(16, Math.round(insets.bottom))}px!important}'})();true;`;
  useEffect(() => { page.current?.injectJavaScript(edges); }, [edges]);
  return (
    <DarkPageModal animationType="slide" onRequestClose={leave}>
      <View style={styles.page}>
        <WebView
          key={attempt}
          ref={page}
          source={{ uri: PAGE }}
          style={styles.page}
          containerStyle={styles.page}
          injectedJavaScriptBeforeContentLoaded={start}
          injectedJavaScript={edges}
          domStorageEnabled
          onError={lost}
          onHttpError={lost}
          onContentProcessDidTerminate={leave}
          onRenderProcessGone={leave}
          originWhitelist={["https://riftn.com"]}
          onShouldStartLoadWithRequest={({ url }) => url === PAGE || url === "about:blank"}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
          overScrollMode="never"
          bounces={false}
          setSupportMultipleWindows={false}
          onMessage={({ nativeEvent: { url, data: message } }) => {
            if (url.startsWith("https://riftn.com/square") && typeof message === "string") said(message);
          }}
        />
        {!here && (
          <Animated.View exiting={FadeOut.duration(220)} style={StyleSheet.absoluteFill}>
            <StreetWait name={t("square.title")} night={NIGHT} picture={DOOR} top={insets.top} onBack={leave}>
              {failed ? <KeepDarkScope><LoadErrorState compact onRetry={retry} /></KeepDarkScope> : undefined}
            </StreetWait>
          </Animated.View>
        )}
      </View>
    </DarkPageModal>
  );
}

/** The way into the town hall square from Stages. */
export function SquareDoor() {
  const { t } = useTranslation(), kids = isKidsModeLocked();
  const [open, setOpen] = useState(false);
  const data = useSquareNow(!kids && !open), flat = useFlatPage();
  if (kids) return null;
  return (
    <ScenePane pinned edge>
    <View style={[styles.row, flat && styles.rowFlat]}>
      <Image source={{ uri: DOOR }} style={styles.picture} contentFit="cover" accessible={false} />
      <View style={styles.words}>
        <Text style={styles.title}>{t("square.title")}</Text>
        <Text style={styles.hint} numberOfLines={2}>{data?.halls[0]?.title || t("square.entryHint")}</Text>
        {!!data?.people && <Text style={styles.hint}>{t("square.here", { people: formatCount(data.people) })}</Text>}
      </View>
      <KitButton label={t("square.enter")} onPress={() => setOpen(true)} />
      {open && <SquareWorld onLeave={() => setOpen(false)} />}
    </View>
    </ScenePane>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  rowFlat: { paddingHorizontal: 16 },
  picture: { width: 96, height: 72, borderRadius: 8, backgroundColor: NIGHT },
  words: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  hint: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  page: { flex: 1, backgroundColor: NIGHT },
});
