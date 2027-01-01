import React, { useCallback, useEffect, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Camera, CameraView } from "expo-camera";
import Svg, { Circle } from "react-native-svg";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { PlayOnceToggle } from "./PlayOnce";
import { storage } from "../../libs/storage";
import { haptic } from "../../libs/haptics";
import { toastError, toastInfo } from "../../libs/toast";
import { KeepDarkScope } from "../../libs/jsx/tone";

/**
 * Voice and round video notes from one button
 * ==========================================
 * Tap the mic to switch it to the camera (and back, remembered). Hold to
 * record in whichever it shows; let go and the note sends. Slide up while
 * holding to lock it, then Send or Cancel. Video notes are a minute at most,
 * from the front camera, and record inside a circle the way they show in
 * the chat. Same gesture as the website (NoteRecordButton.tsx).
 */
export type NoteMode = "voice" | "video";
const MODE_KEY = "chat-note-mode";
const HOLD_MS = 380;
const LOCK_PX = 64;
export const VIDEO_NOTE_MS = 60_000;

export function useNoteMode(): [NoteMode, () => NoteMode] {
  const [mode, setMode] = useState<NoteMode>(() => {
    try { return storage.getString(MODE_KEY) === "video" ? "video" : "voice"; } catch { return "voice"; }
  });
  const ref = useRef(mode);
  ref.current = mode;
  const toggle = useCallback(() => {
    const next: NoteMode = ref.current === "voice" ? "video" : "voice";
    ref.current = next;
    setMode(next);
    try { storage.set(MODE_KEY, next); } catch { /* storage unavailable */ }
    return next;
  }, []);
  return [mode, toggle];
}

export interface NoteGesture {
  mode: NoteMode;
  onToggle: () => void;
  onHoldStart: () => void;
  onHoldEnd: () => void;
  onLock: () => void;
  onCancel: () => void;
}

/** The press handlers for the note button: tap, hold, slide up to lock. */
export function useNoteHold(gesture: NoteGesture | undefined, disabled?: boolean) {
  const latest = useRef(gesture);
  latest.current = gesture;
  const off = useRef(disabled);
  off.current = disabled;
  const state = useRef<{ timer: ReturnType<typeof setTimeout> | null; holding: boolean; locked: boolean }>({ timer: null, holding: false, locked: false });
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !off.current && !!latest.current,
    onMoveShouldSetPanResponder: () => false,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      const s = state.current;
      s.holding = false; s.locked = false;
      s.timer = setTimeout(() => {
        s.timer = null;
        s.holding = true;
        haptic.press();
        latest.current?.onHoldStart();
      }, HOLD_MS);
    },
    onPanResponderMove: (_e, g) => {
      const s = state.current;
      if (s.holding && !s.locked && g.dy < -LOCK_PX) {
        s.locked = true;
        haptic.select();
        latest.current?.onLock();
      }
    },
    onPanResponderRelease: () => {
      const s = state.current;
      if (s.timer) { clearTimeout(s.timer); s.timer = null; haptic.tap(); latest.current?.onToggle(); return; }
      if (s.holding && !s.locked) latest.current?.onHoldEnd();
      s.holding = false;
    },
    onPanResponderTerminate: () => {
      const s = state.current;
      if (s.timer) { clearTimeout(s.timer); s.timer = null; return; }
      if (s.holding && !s.locked) latest.current?.onCancel();
      s.holding = false;
    },
  })).current;
  useEffect(() => () => { if (state.current.timer) clearTimeout(state.current.timer); }, []);
  return gesture ? responder.panHandlers : {};
}

/** Recording a round video note: start, lock, stop (send or not). */
export function useVideoNoteRecorder(onDone: (uri: string, durationMs: number) => void) {
  const { t } = useTranslation();
  const camera = useRef<CameraView>(null);
  const [active, setActive] = useState(false);
  const [recording, setRecording] = useState(false);
  const [locked, setLocked] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const gen = useRef(0);
  const send = useRef(true);
  const wantRecord = useRef(false);
  const recordingRef = useRef(false);
  const startedAt = useRef(0);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setElapsedMs(Date.now() - startedAt.current), 100);
    return () => clearInterval(timer);
  }, [recording]);

  /** Starts the camera, or asks for it first (never mid-hold: the prompt would swallow the release). */
  const begin = useCallback(async () => {
    const mine = ++gen.current;
    try {
      const [cam, mic] = await Promise.all([Camera.getCameraPermissionsAsync(), Camera.getMicrophonePermissionsAsync()]);
      if (!cam.granted || !mic.granted) {
        const c = cam.granted ? cam : await Camera.requestCameraPermissionsAsync();
        const m = mic.granted ? mic : await Camera.requestMicrophonePermissionsAsync();
        if (c.granted && m.granted) toastInfo(t("dm.videoNoteMode", { defaultValue: "Video note: hold to record" }));
        else toastError(t("dm.videoNoteNoCamera", { defaultValue: "Couldn't use your camera" }));
        return;
      }
    } catch {
      toastError(t("dm.videoNoteNoCamera", { defaultValue: "Couldn't use your camera" }));
      return;
    }
    if (gen.current !== mine) return; // let go already
    send.current = true;
    wantRecord.current = true;
    setLocked(false);
    setElapsedMs(0);
    setActive(true);
  }, [t]);

  const onCameraReady = useCallback(async () => {
    if (!wantRecord.current || recordingRef.current || !camera.current) return;
    wantRecord.current = false;
    recordingRef.current = true;
    startedAt.current = Date.now();
    setRecording(true);
    let uri: string | undefined;
    try {
      const result = await camera.current.recordAsync({ maxDuration: VIDEO_NOTE_MS / 1000 });
      uri = result?.uri;
    } catch (error) {
      console.warn("[VideoNote] record failed", error);
      toastError(t("dm.videoNoteFailedSend", { defaultValue: "Couldn't send the video note" }));
    }
    const ms = Date.now() - startedAt.current;
    recordingRef.current = false;
    setRecording(false);
    setActive(false);
    setLocked(false);
    if (uri && send.current && ms > 700) done.current(uri, ms);
  }, [t]);

  const stop = useCallback((shouldSend: boolean) => {
    gen.current += 1;
    send.current = shouldSend;
    wantRecord.current = false;
    if (recordingRef.current) {
      try { camera.current?.stopRecording(); } catch { /* already stopped */ }
    } else {
      setActive(false);
      setLocked(false);
    }
  }, []);

  const lock = useCallback(() => setLocked(true), []);

  return { camera, active, recording, locked, elapsedMs, begin, stop, lock, onCameraReady };
}

export type VideoNoteRecorder = ReturnType<typeof useVideoNoteRecorder>;

/** The full-screen recorder: the camera in a circle, a ring for the minute, Send / Cancel once locked. */
export const VideoNoteOverlay: React.FC<{ rec: VideoNoteRecorder; playOnce?: boolean; onTogglePlayOnce?: () => void }> = ({ rec, playOnce = false, onTogglePlayOnce }) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  if (!rec.active) return null;
  const S = Math.min(Math.round(width * 0.72), 300);
  // A square camera preview masked to a circle with a ring in the backdrop
  // colour: Android's preview surface ignores rounded clipping.
  const B = Math.ceil(S * 0.25);
  const R = 48;
  const C = 2 * Math.PI * R;
  const progress = Math.min(1, rec.elapsedMs / VIDEO_NOTE_MS);
  const secs = Math.floor(rec.elapsedMs / 1000);
  return (
    <KeepDarkScope>
      <View style={styles.backdrop} pointerEvents="box-none">
        <View style={{ width: S, height: S }} pointerEvents="none">
          <View style={[StyleSheet.absoluteFill, { borderRadius: S / 2, overflow: "hidden", backgroundColor: "#000" }]}>
            <CameraView ref={rec.camera} style={StyleSheet.absoluteFill} facing="front" mode="video" mirror videoQuality="480p" onCameraReady={rec.onCameraReady} />
          </View>
          <View style={{ position: "absolute", left: -B, top: -B, width: S + 2 * B, height: S + 2 * B, borderRadius: (S + 2 * B) / 2, borderWidth: B, borderColor: BACKDROP }} />
          <View style={{ position: "absolute", left: -6, top: -6, width: S + 12, height: S + 12 }}>
            <Svg viewBox="0 0 100 100" width="100%" height="100%">
              <Circle cx={50} cy={50} r={R} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={1.6} />
              <Circle cx={50} cy={50} r={R} fill="none" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round"
                strokeDasharray={`${C}`} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 50 50)" />
            </Svg>
          </View>
        </View>
        <View style={styles.timer} pointerEvents="none">
          <View style={styles.dot} />
          <Text style={styles.timerText}>{`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`}</Text>
        </View>
        {rec.locked ? (
          <View style={styles.row}>
            <Pressable onPress={() => rec.stop(false)} style={({ pressed }) => [styles.quiet, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Text style={styles.quietText}>{t("common.cancel", { defaultValue: "Cancel" })}</Text>
            </Pressable>
            {onTogglePlayOnce ? <PlayOnceToggle on={playOnce} onToggle={onTogglePlayOnce} size={42} radius={10} chip="below" /> : null}
            <Pressable onPress={() => rec.stop(true)} style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Text style={styles.primaryText}>{t("dm.send", { defaultValue: "Send" })}</Text>
            </Pressable>
          </View>
        ) : (
          <NoteHoldHint />
        )}
      </View>
    </KeepDarkScope>
  );
};

/** "Slide up to lock / Let go to send", shown while a note is held. */
export const NoteHoldHint: React.FC<{ confirmVoice?: boolean }> = ({ confirmVoice }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.hint} pointerEvents="none">
      <View style={styles.hintRow}>
        <Icon name="ChevronUp" size={14} color="rgba(255,255,255,0.85)" />
        <Icon name="Lock" size={12} color="rgba(255,255,255,0.85)" />
        <Text style={styles.hintText}>{t("dm.noteSlideToLock", { defaultValue: "Slide up to lock" })}</Text>
      </View>
      {!confirmVoice && <Text style={styles.hintSub}>{t("dm.noteReleaseToSend", { defaultValue: "Let go to send" })}</Text>}
    </View>
  );
};

const BACKDROP = "#0B0B0C";

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 50,
    elevation: 50,
    backgroundColor: BACKDROP,
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
    paddingHorizontal: 16,
  },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#EF4444" },
  timerText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", gap: 8 },
  quiet: {
    height: 42, paddingHorizontal: 16, borderRadius: 10, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)",
  },
  quietText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  primary: { height: 42, paddingHorizontal: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  primaryText: { color: "#0A0A0C", fontSize: 14, fontWeight: "600" },
  hint: { alignItems: "center", gap: 4 },
  hintRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  hintText: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "500" },
  hintSub: { color: "rgba(255,255,255,0.6)", fontSize: 12 },
});
