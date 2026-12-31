/**
 * TipVoiceNote: record the line that goes with a live gift in your own voice.
 *
 * One row with three states: a quiet "Record your voice" key, the take while
 * it is being made (level bars, the time, Stop), and the finished clip (play
 * it back, its length, remove it). The clip itself is held by the tip sheet,
 * which uploads it when the gift is sent.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { createAudioPlayer } from "expo-audio";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { haptic } from "../../libs/haptics";
import { configureForPlayback } from "../../libs/audioSession";
import { useVoiceRecorder } from "../../hooks/useVoiceRecorder";
import type { TipVoiceClip } from "../../libs/tipVoice";

const BARS = 24;

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

interface Props {
  clip: TipVoiceClip | null;
  onClip: (clip: TipVoiceClip | null) => void;
  /** Longest take, in seconds. It stops itself there. */
  maxSeconds: number;
  disabled?: boolean;
  /** Words on the button that starts a take, and on the finished clip. */
  label?: string;
  clipLabel?: string;
  /** Told while a take is being made, so the sheet can hold its own buttons. */
  onRecording?: (recording: boolean) => void;
}

export default function TipVoiceNote({ clip, onClip, maxSeconds, disabled, label, clipLabel, onRecording }: Props) {
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  const preview = useRef<ReturnType<typeof createAudioPlayer> | null>(null);

  const recorder = useVoiceRecorder({
    maxDurationMs: maxSeconds * 1000,
    onRecordingComplete: ({ uri, durationMs, mimeType }) => {
      haptic.success();
      onClip({ uri, mimeType, seconds: Math.min(maxSeconds, Math.max(1, Math.round(durationMs / 1000))) });
    },
    onCancel: () => {},
  });

  const recording = recorder.isRecording || recorder.isStopping;
  const tellRecording = useRef(onRecording);
  tellRecording.current = onRecording;
  useEffect(() => {
    tellRecording.current?.(recording);
    return () => { if (recording) tellRecording.current?.(false); };
  }, [recording]);

  const stopPreview = useCallback(() => {
    const player = preview.current;
    preview.current = null;
    setPlaying(false);
    if (!player) return;
    try { player.pause(); } catch {}
    try { player.remove(); } catch {}
  }, []);

  // The preview belongs to one clip: a new take or a removed one ends it.
  useEffect(() => stopPreview, [clip?.uri, stopPreview]);

  const togglePreview = useCallback(async () => {
    if (!clip) return;
    if (preview.current) { stopPreview(); return; }
    haptic.select();
    try {
      await configureForPlayback().catch(() => undefined);
      const player = createAudioPlayer({ uri: clip.uri });
      preview.current = player;
      player.addListener("playbackStatusUpdate", (status) => {
        if (status?.didJustFinish && preview.current === player) stopPreview();
      });
      player.play();
      setPlaying(true);
    } catch {
      stopPreview();
    }
  }, [clip, stopPreview]);

  if (recording) {
    const levels = recorder.meterBars.slice(-BARS);
    return (
      <View testID="tip-voice-recording" style={styles.row}>
        <View style={styles.liveDot} />
        <View style={styles.bars}>
          {Array.from({ length: BARS }, (_, i) => {
            const level = levels[i - (BARS - levels.length)] ?? 0.05;
            return <View key={i} style={[styles.bar, { height: 3 + level * 17 }]} />;
          })}
        </View>
        <Text style={styles.time}>{`${clock(recorder.elapsedMs / 1000)} / ${clock(maxSeconds)}`}</Text>
        <TouchableOpacity
          testID="tip-voice-stop"
          onPress={() => { haptic.select(); void recorder.stopRecording(); }}
          disabled={recorder.isStopping}
          activeOpacity={0.7}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("liveGift.voiceStop", "Stop")}
          style={styles.key}
        >
          <Icon name="Square" size={12} color="#F9FBFF" />
          <Text style={styles.keyText} numberOfLines={1}>{t("liveGift.voiceStop", "Stop")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (clip) {
    return (
      <View testID="tip-voice-recorded" style={styles.row}>
        <TouchableOpacity
          testID="tip-voice-play"
          onPress={togglePreview}
          disabled={disabled}
          activeOpacity={0.7}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={playing ? t("liveGift.voicePause", "Pause") : t("liveGift.voiceNote", "Your voice")}
          style={styles.round}
        >
          <Icon name={playing ? "Square" : "Play"} size={12} color="#F9FBFF" />
        </TouchableOpacity>
        <Text style={styles.clipText} numberOfLines={1}>
          {clipLabel ?? t("liveGift.voiceNote", "Your voice")}
          <Text style={styles.time}>{`  ${clock(clip.seconds)}`}</Text>
        </Text>
        <TouchableOpacity
          testID="tip-voice-remove"
          onPress={() => { haptic.select(); onClip(null); }}
          disabled={disabled}
          activeOpacity={0.7}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t("liveGift.voiceRemove", "Remove recording")}
          style={styles.round}
        >
          <Icon name="Trash2" size={13} color="#F9FBFF" />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <TouchableOpacity
        testID="tip-voice-record"
        onPress={() => { haptic.select(); Keyboard.dismiss(); void recorder.startRecording(); }}
        disabled={disabled}
        activeOpacity={0.7}
        hitSlop={8}
        accessibilityRole="button"
        style={styles.key}
      >
        <Icon name="Mic" size={14} color="#F9FBFF" />
        <Text style={styles.keyText} numberOfLines={1}>{label ?? t("liveGift.voiceRecord", "Record your voice")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 36,
    marginTop: 4,
  },
  key: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  keyText: {
    color: "#F9FBFF",
    fontSize: 13,
    fontWeight: "600",
  },
  round: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.06)",
    flexShrink: 0,
  },
  clipText: {
    flex: 1,
    color: "#F9FBFF",
    fontSize: 13,
    fontWeight: "600",
  },
  time: {
    color: "rgba(249,251,255,0.7)",
    fontSize: 12,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#F87171",
    flexShrink: 0,
  },
  bars: {
    flex: 1,
    height: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    overflow: "hidden",
  },
  bar: {
    width: 2,
    borderRadius: 1,
    backgroundColor: "#F9FBFF",
  },
});
