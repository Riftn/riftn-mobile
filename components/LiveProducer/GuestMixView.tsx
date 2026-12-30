import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useTranslation } from "react-i18next";
import { toastError } from "../../libs/toast";
import type { GuestOutput, HostIdentity } from "../../services/hostedLiveRoom";
import type { MixEvent } from "../../services/liveMix";
import { phoneMixController, type LiveMix, type MixInputs } from "./phoneMixController";

// A fixed document with no links, cookies, site login or camera permissions.
// The only code it loads is the production client's versioned mixer module.
const origin = "https://riftn.com/";
const documentSource = {
  baseUrl: origin,
  html: `<!doctype html><html><head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src https://riftn.com/assets/ 'wasm-unsafe-eval'; connect-src https: wss:; media-src blob:; worker-src blob:; style-src 'unsafe-inline'; frame-src 'none'; base-uri 'none'; form-action 'none'">
    <style>body{margin:0;background:#000}video{display:block;width:100vw;height:100vh;object-fit:contain}</style>
    </head><body><video muted playsinline autoplay></video>
    <script type="module" src="https://riftn.com/assets/riftn-live-mixer-v1.js"></script>
    </body></html>`,
};
const ownDocument = (url: string) => url === origin || url === "about:blank" || url === "https://riftn.com";

export interface MixHost {
  identity: HostIdentity;
  onOutput: (output: GuestOutput | null) => void;
}

export function GuestMixView({ host, input, visible, epoch, select }: {
  host: MixHost;
  input: MixInputs;
  visible: boolean;
  epoch: number;
  select: (mix: LiveMix | null) => void;
}) {
  const view = useRef<WebView>(null);
  const latest = useRef(input);
  latest.current = input;
  const controller = useRef<ReturnType<typeof phoneMixController> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { t } = useTranslation();
  const close = () => {
    const current = controller.current;
    controller.current = null;
    if (current) {
      current.close();
      host.onOutput(null);
    }
  };
  useEffect(() => close, [host.onOutput, host.identity.wallet, host.identity.streamId]);
  useEffect(() => {
    controller.current?.updateInputs();
  }, [input.camera, input.mic, epoch]);
  const failure = () => {
    const hadController = !!controller.current;
    close();
    if (!hadController) return;
    toastError(t("coHost.disconnected", "Co-host disconnected. Try again."));
    setAttempt(value => value + 1);
  };
  const receive = ({ nativeEvent }: WebViewMessageEvent) => {
    if (!ownDocument(nativeEvent.url) || nativeEvent.data.length > 128000) return;
    let message: MixEvent;
    try { message = JSON.parse(nativeEvent.data); } catch { return; }
    if (!message || typeof message.kind !== "string") return;
    if (message.kind === "ready" && message.version === 1) {
      if (controller.current) { failure(); return; }
      const current = phoneMixController(host.identity, () => latest.current, data => {
        view.current?.injectJavaScript("window.receiveLiveMix?.(" + JSON.stringify(data) + ");true;");
      }, select, failure);
      controller.current = current;
      host.onOutput(current.output);
    } else controller.current?.receive(message);
  };

  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      style={visible ? { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }
        : { position: "absolute", width: 1, height: 1, bottom: 0, left: 0, overflow: "hidden" }}>
      <WebView ref={view} key={attempt} source={documentSource} incognito
        originWhitelist={["*"]} onShouldStartLoadWithRequest={request => ownDocument(request.url)}
        mixedContentMode="never" allowFileAccess={false} thirdPartyCookiesEnabled={false}
        javaScriptCanOpenWindowsAutomatically={false} mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="deny" allowsInlineMediaPlayback scrollEnabled={false}
        onMessage={receive} onError={failure} onRenderProcessGone={failure} onContentProcessDidTerminate={failure} />
    </View>
  );
}
