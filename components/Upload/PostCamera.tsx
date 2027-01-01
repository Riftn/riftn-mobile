import React, { useEffect, useRef, useState } from "react";
import { AppState, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView } from "expo-camera";
import type { ImagePickerAsset } from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { runWithPermissions } from "../../libs/permissions.util";
import { shareAudioWhenSilent } from "../../libs/videoAudioMixing";
import Icon from "../ui/Icon";

type Props = { onClose: () => void; onCapture: (asset: ImagePickerAsset) => void };

export function PostCamera({ onClose, onCapture }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const leaving = useRef(false);
  const started = useRef(false);
  const held = useRef(false);
  const [front, setFront] = useState(false);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<"picture" | "video">("picture");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState(false);
  const [asset, setAsset] = useState<ImagePickerAsset>();
  const player = useVideoPlayer(asset?.type === "video" ? asset.uri : null, preview => {
    shareAudioWhenSilent(preview);
  });
  const close = () => {
    leaving.current = true;
    if (started.current) camera.current?.stopRecording();
    onClose();
  };
  useEffect(() => {
    leaving.current = false;
    const sub = AppState.addEventListener("change", state => {
      if (state === "background" && started.current) camera.current?.stopRecording();
    });
    return () => { leaving.current = true; sub.remove(); };
  }, []);
  const reset = () => {
    started.current = false;
    setBusy(false);
    setReady(false);
    setRecording(false);
    setAsset(undefined);
    setMode("picture");
  };
  const shoot = async () => {
    if (held.current || busy || !ready || !camera.current) return;
    if (recording) {
      setBusy(true);
      camera.current.stopRecording();
      return;
    }
    setBusy(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.95 });
      if (!photo) throw new Error();
      if (!leaving.current) setAsset({ uri: photo.uri, type: "image", width: photo.width, height: photo.height, mimeType: "image/jpeg" });
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  const hold = async () => {
    if (recording || busy || !ready) return;
    held.current = true;
    setBusy(true);
    let allowed = false;
    try {
      await runWithPermissions(["microphone"], async () => { allowed = true; });
      if (!allowed || leaving.current) { setBusy(false); return; }
      setReady(false);
      setMode("video");
    } catch { setBusy(false); setError(true); }
  };
  const cameraReady = async () => {
    if (leaving.current || !camera.current) return;
    setReady(true);
    if (mode !== "video" || started.current) return;
    started.current = true;
    setBusy(false);
    setRecording(true);
    const start = Date.now();
    try {
      const file = await camera.current.recordAsync({ maxDuration: 180 });
      if (!file?.uri) throw new Error();
      if (!leaving.current) setAsset({
        uri: file.uri, type: "video", width: 0, height: 0, duration: Date.now() - start,
        mimeType: file.uri.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4",
      });
    } catch { if (!leaving.current) { reset(); setError(true); } }
    finally { started.current = false; setRecording(false); setBusy(false); }
  };
  return <Modal visible animationType="slide" onRequestClose={close}>
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      {asset ? asset.type === "video"
        ? <VideoView style={StyleSheet.absoluteFill} player={player} contentFit="contain" nativeControls />
        : <Image style={StyleSheet.absoluteFill} source={{ uri: asset.uri }} resizeMode="contain" />
        : !error && <CameraView key={mode + String(front)} ref={camera} mode={mode}
            facing={front ? "front" : "back"} style={StyleSheet.absoluteFill}
            onCameraReady={cameraReady} onMountError={() => { setError(true); setBusy(false); }} />}
      <View style={[styles.row, { top: insets.top + 8 }]}>
        <Pressable style={styles.key} accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={close}>
          <Icon name="X" color="#fff" size={24} />
        </Pressable>
        {!asset && !recording && !busy && !error && <Pressable style={styles.key} accessibilityRole="button"
          accessibilityLabel={t("camera.flip", "Flip camera")} onPress={() => { setReady(false); setFront(v => !v); }}>
          <Icon name="RefreshCw" color="#fff" size={23} />
        </Pressable>}
      </View>
      <View style={[styles.row, { bottom: insets.bottom + 18, justifyContent: "space-evenly" }]}>
        {error ? <Pressable style={styles.key} onPress={() => { reset(); setError(false); }}>
          <Text style={styles.label}>{t("common.retry", "Retry")}</Text>
        </Pressable> : asset ? <>
          <Pressable accessibilityRole="button" style={styles.key} onPress={reset}>
            <Text style={styles.label}>{t("camera.retake", "Retake")}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.key} onPress={() => {
            if (leaving.current) return;
            leaving.current = true;
            const size = asset.type === "video" ? player.videoTrack?.size : undefined;
            onCapture(size ? { ...asset, width: size.width, height: size.height } : asset);
          }}>
            <Text style={styles.label}>{t("common.done", "Done")}</Text>
          </Pressable>
        </> : <Pressable accessibilityRole="button" disabled={!ready || busy}
          accessibilityLabel={recording ? t("assistant.stopRecording", "Stop") : t("post.shutter", "Tap for a photo. Hold for video.")}
          onPressIn={() => { held.current = false; }} delayLongPress={400}
          onLongPress={recording ? undefined : hold} onPress={shoot}
          style={[styles.shutter, { opacity: ready && !busy ? 1 : 0.5 }]}>
          <View style={recording ? styles.stop : styles.photo} />
        </Pressable>}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  row: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  key: { minWidth: 48, minHeight: 48, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#000a", borderRadius: 24 },
  label: { color: "white", fontSize: 16, fontWeight: "600" },
  shutter: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: "white", alignItems: "center", justifyContent: "center" },
  photo: { width: 64, height: 64, borderRadius: 32, backgroundColor: "white" },
  stop: { width: 32, height: 32, borderRadius: 5, backgroundColor: "#ef4444" },
});
