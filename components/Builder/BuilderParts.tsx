/**
 * The sandboxed view a generated Builder app renders in — used by the
 * /builder/preview/:id screen, which is where the links @assistant sends land.
 */
import React, { useEffect, useState } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { WebView } from "react-native-webview";
import { useTranslation } from "react-i18next";
import { openInApp } from "../../libs/links.utils";
import { builderStorageBase, loadBuilderAppHtml } from "../../services/builder.service";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { PageEmpty } from "../page/PageKit";

/**
 * Renders a generated app. The HTML is untrusted, AI-written code: no bridge
 * (no onMessage / injected JS), no popups, and any navigation away from the
 * app's own Storage folder opens in the browser instead of inside this view.
 */
export function BuilderAppView(props: { projectId: string; version?: number; nonce: number; uri?: string | null; /** Round the running app only: a notice brings its own pane. */ frame?: ViewStyle }) {
  // On its own origin (<slug>.dhb.gg) the app loads directly, with real storage.
  if (props.uri) return <HostedAppView uri={props.uri} nonce={props.nonce} frame={props.frame} />;
  return <MirroredAppView {...props} />;
}

function HostedAppView({ uri, nonce, frame }: { uri: string; nonce: number; frame?: ViewStyle }) {
  const origin = new URL(uri).origin;
  return (
    <View style={[{ flex: 1 }, frame]}>
      <WebView
        key={`${uri}-${nonce}`}
        source={{ uri }}
        style={{ flex: 1, backgroundColor: "#fff" }}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        allowFileAccess={false}
        onShouldStartLoadWithRequest={(req) => {
          const url = req.url || "";
          if (!/^https?:/i.test(url) || url.startsWith(origin) || req.isTopFrame === false) return true;
          void openInApp(url);
          return false;
        }}
      />
    </View>
  );
}

function MirroredAppView({ projectId, version, nonce, frame }: { projectId: string; version?: number; nonce: number; frame?: ViewStyle }) {
  const { t } = useTranslation();
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const base = builderStorageBase(projectId);

  useEffect(() => {
    let cancelled = false;
    setHtml(null);
    setFailed(false);
    loadBuilderAppHtml(projectId, version)
      .then((h) => !cancelled && setHtml(h))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [projectId, version, nonce]);

  if (failed) {
    return <PageEmpty icon="wand" title={t("builder.notAvailable")} />;
  }
  if (!html) {
    return (
      <View style={styles.center} accessibilityLabel={t("builder.gettingReady")}>
        <PageContentSkeleton section={false} shape="tiles" count={4} style={{ alignSelf: "stretch" }} />
      </View>
    );
  }
  return (
    <View style={[{ flex: 1 }, frame]}>
      <WebView
        key={`${projectId}-${nonce}`}
        source={{ html, baseUrl: base }}
        originWhitelist={["*"]}
        style={{ flex: 1, backgroundColor: "#fff" }}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        allowFileAccess={false}
        onShouldStartLoadWithRequest={(req) => {
          const url = req.url || "";
          if (!/^https?:/i.test(url) || url.startsWith(base) || req.isTopFrame === false) return true;
          void openInApp(url);
          return false;
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
});
