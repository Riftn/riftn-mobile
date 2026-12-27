import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import DarkPageModal from "../ui/DarkPageModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { WebView } from "react-native-webview";
import { File, Paths } from "expo-file-system";
import { Buffer } from "buffer";
import { MAX_FEATURE_ATTACHMENT_BYTES, type FeatureAttachment } from "../../hooks/useFeatureRequests";
import { html } from "./requestVideoHtml";

const source = { html };
const chunkSize = 384 * 1024;

export default function RequestVideoEditor({ file, onClose, onSave }: {
  file: FeatureAttachment;
  onClose: () => void;
  onSave: (file: FeatureAttachment) => void;
}) {
  const { t } = useTranslation();
  // Read from the app's own provider, outside the Modal: a SafeAreaView inside
  // the Modal's window measured no insets on iPhone, so Save and Cancel sat
  // under the status bar.
  const insets = useSafeAreaInsets();
  const labels = {
    cancel: t("common.cancel", "Cancel"), title: t("upload.editVideo", "Edit video"),
    save: t("common.save", "Save"), from: t("copy.e4bb9f1ece9a", "Start"), to: t("copy.f4db1e48476f", "End"),
    sound: t("common.mute", "Mute"), original: t("upload.studio.original", "Original"),
    crop: t("editor.layer.crop", "Crop"), play: t("editor.canvas.play", "Play"),
    error: t("features.videoEditFailed", "Could not export this video. Cancel to keep the original.")
  };
  const view = useRef<WebView>(null);
  const [failed, setFailed] = useState(false);
  const input = useRef<ReturnType<File["open"]> | null>(null);
  const output = useRef<ReturnType<File["open"]> | null>(null);
  const temp = useRef<File | null>(null);
  const written = useRef(0);
  useEffect(() => () => {
    input.current?.close();
    output.current?.close();
    if (temp.current?.exists) temp.current.delete();
  }, []);

  // Acknowledge one chunk at a time in both directions. Never put the full
  // recording in a bridge message or upload the original on export failure.
  function receive(raw: string) {
    try {
      const message = JSON.parse(raw);
      if (message.cancel) return onClose();
      if (message.next) {
        const handle = input.current ??= new File(file.uri).open();
        const remaining = (handle.size ?? 0) - (handle.offset ?? 0);
        const bytes = remaining > 0 ? handle.readBytes(Math.min(chunkSize, remaining)) : [];
        const data = Buffer.from(new Uint8Array(bytes)).toString("base64");
        const last = remaining <= chunkSize;
        const args = [data, last ? file.mimeType || "video/mp4" : null, last ? labels : null];
        view.current?.injectJavaScript("receive(..." + JSON.stringify(args) + "); true;");
        if (last) { handle.close(); input.current = null; }
      } else if (message.type === "video/mp4" || message.type === "video/webm") {
        const dest = new File(Paths.cache, "clip-" + Date.now() + "." + message.type.slice(6));
        dest.create();
        temp.current = dest;
        output.current = dest.open();
        view.current?.injectJavaScript("writeNext(); true;");
      } else if (message.chunk && output.current) {
        const bytes = Buffer.from(message.chunk, "base64");
        written.current += bytes.length;
        if (written.current > MAX_FEATURE_ATTACHMENT_BYTES) throw new Error();
        output.current.writeBytes(bytes);
        view.current?.injectJavaScript("writeNext(); true;");
      } else if (message.done && output.current && temp.current && written.current) {
        output.current.close();
        output.current = null;
        const dest = temp.current;
        if (dest.size !== written.current) throw new Error();
        temp.current = null;
        onSave({ uri: dest.uri, fileName: dest.name, mimeType: dest.name.endsWith(".mp4") ? "video/mp4" : "video/webm" });
      }
    } catch { setFailed(true); }
  }

  return (
    <DarkPageModal visible onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "hsla(225, 11%, 7%, 1)", paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
        {failed ? <Pressable onPress={onClose} style={{ padding: 24 }}>
          <Text style={{ color: "white" }}>{labels.error} · {labels.cancel}</Text>
        </Pressable> :
          <WebView ref={view} source={source} originWhitelist={["*"]} allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false} onMessage={event => receive(event.nativeEvent.data)}
            onError={() => setFailed(true)} onContentProcessDidTerminate={() => setFailed(true)}
            onRenderProcessGone={() => setFailed(true)} />}
      </View>
    </DarkPageModal>
  );
}
