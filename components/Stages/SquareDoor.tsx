import React, { useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { WebView } from "react-native-webview";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuthState } from "../../context/AuthContext";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { getAuthToken } from "../../libs/auth.utils";
import { formatCount } from "../../libs/format-count";
import { isKidsModeLocked } from "../../libs/kids-mode-lock";
import { KitButton } from "../page/PageKit";

const PAGE = "https://riftn.com/square?app=1";
const NIGHT = "#0a1126";
type Now = { people: number; halls: { title: string }[] };

/** The way into the town hall square, and the square itself, which is the web page in a full screen. */
export function SquareDoor() {
  const { t } = useTranslation(), insets = useSafeAreaInsets();
  const { isSignedIn } = useAuthState(), signIn = useOpenSignIn();
  const [open, setOpen] = useState(false), [here, setHere] = useState(false);
  const page = useRef<WebView>(null), kids = isKidsModeLocked();
  const { data } = useQuery({
    queryKey: ["square-now"], refetchInterval: 30_000, enabled: !kids && !open,
    queryFn: async (): Promise<Now> => {
      const reply = await fetch("https://api.dehub.io/api/square");
      if (!reply.ok) throw new Error(`square ${reply.status}`);
      return reply.json();
    },
  });
  if (kids) return null;
  const leave = () => { setHere(false); setOpen(false); };
  const said = (message: string) => {
    // The square has its own way out. Until it speaks, or if it never loads, ours stays.
    setHere(true);
    if (message === "hq:exit") leave();
    else if (message === "hq:signin") { leave(); signIn(); }
    // The square uses this account. Only the square's own page is answered.
    else if (message === "hq:token") {
      void (isSignedIn ? getAuthToken() : Promise.resolve(null)).then((token) =>
        page.current?.postMessage(JSON.stringify({ type: "hq:auth", token: token || "" })));
    } else if (message.startsWith("square:share:https://riftn.com/square")) {
      void Share.share({ message: message.slice("square:share:".length) }).catch(() => undefined);
    }
  };
  return (
    <View style={styles.row}>
      <Image source={{ uri: "https://riftn.com/square/door.webp" }} style={styles.picture} contentFit="cover" accessible={false} />
      <View style={styles.words}>
        <Text style={styles.title}>{t("square.title")}</Text>
        <Text style={styles.hint} numberOfLines={2}>{data?.halls[0]?.title || t("square.entryHint")}</Text>
        {!!data?.people && <Text style={styles.hint}>{t("square.here", { people: formatCount(data.people) })}</Text>}
      </View>
      <KitButton label={t("square.enter")} onPress={() => setOpen(true)} />
      {open && (
        <Modal visible animationType="slide" onRequestClose={leave}>
          <View style={[styles.page, !here && { paddingTop: insets.top }]}>
            {!here && (
              <Pressable accessibilityRole="button" onPress={leave} style={styles.back}>
                <Text style={styles.backWord}>{t("stages.back")}</Text>
              </Pressable>
            )}
            <WebView
              ref={page}
              source={{ uri: PAGE }}
              style={styles.page}
              startInLoadingState
              renderLoading={() => <View style={[StyleSheet.absoluteFill, styles.wait]}><ActivityIndicator color="#ffffff" size="large" /></View>}
              onError={() => setHere(false)}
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
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  picture: { width: 96, height: 72, borderRadius: 8, backgroundColor: NIGHT },
  words: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  hint: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  page: { flex: 1, backgroundColor: NIGHT },
  wait: { backgroundColor: NIGHT, alignItems: "center", justifyContent: "center" },
  back: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
  backWord: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
});
