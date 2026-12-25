import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import * as FileSystem from 'expo-file-system/legacy';
import { Haptics } from '../../libs/haptics';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder';
import { runCreatorAudio } from '../../services/creator-audio.service';
import { tidyDictationLocally } from '../../libs/dictationTidy';
import { toastError } from '../../libs/toast';
import Icon from '../ui/Icon';

/** A press shorter than this is a tap: it keeps recording until the next tap. */
const TAP_MS = 350;

type Props = {
  walletAddress?: string | null;
  /** Gets what was said, ready to send as the next message. */
  onText: (text: string) => void;
  disabled?: boolean;
};

export default function AssistantVoiceNoteButton(props: Props) {
  // Leaving the tab unmounts it, which closes the mic.
  const focused = useIsFocused();
  return focused ? <VoiceNoteControl {...props} /> : null;
}

/**
 * Voice notes for the Assistant: tap the mic, talk, tap again to send (or
 * hold and let go). The take is written up and sent as your message, so the
 * Assistant answers it like anything typed.
 */
function VoiceNoteControl({ walletAddress, onText, disabled }: Props) {
  const { t } = useTranslation();
  const [working, setWorking] = useState(false);
  const [locked, setLocked] = useState(false);
  const pressedAt = useRef(0);
  const holding = useRef(false);
  const mounted = useRef(true);
  const latest = useRef(onText);
  latest.current = onText;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const noSpeech = () => t('assistant.voiceNoteNoSpeech', "Didn't catch that. Try again or type it.");
  const recorder = useVoiceRecorder({
    maxDurationMs: 120_000,
    onCancel: () => { if (mounted.current) setLocked(false); },
    onRecordingComplete: async ({ uri, mimeType }) => {
      setLocked(false);
      setWorking(true);
      try {
        const info = await FileSystem.getInfoAsync(uri);
        if (!info.exists) throw new Error(noSpeech());
        const { transcript } = await runCreatorAudio('', {
          task: 'transcribe', plainDictation: true,
          media: { uri, mimeType, size: info.size, name: 'voice-note.m4a' },
        }, walletAddress);
        const spoken = tidyDictationLocally(transcript ?? '');
        if (!spoken) throw new Error(noSpeech());
        if (mounted.current) latest.current(spoken);
      } catch (error) {
        if (mounted.current) toastError(error instanceof Error ? error.message : noSpeech());
      } finally {
        if (mounted.current) setWorking(false);
        await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      }
    },
  });

  const recording = recorder.isRecording || locked;
  const onPressIn = () => {
    if (disabled || working || recorder.isStopping) return;
    if (recording) { void recorder.stopRecording(); return; }
    pressedAt.current = Date.now();
    holding.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void recorder.startRecording();
  };
  const onPressOut = () => {
    if (!holding.current) return;
    holding.current = false;
    // Short press, or the mic is still being allowed: keep going until a tap.
    if (Date.now() - pressedAt.current < TAP_MS || !recorder.isRecording) { setLocked(true); return; }
    void recorder.stopRecording();
  };
  const cancel = () => {
    holding.current = false;
    setLocked(false);
    void recorder.cancelRecording();
  };

  const seconds = Math.floor(recorder.elapsedMs / 1000);
  const label = working
    ? t('assistant.voiceNoteWorking', 'Writing up your voice note…')
    : recording
      ? t('assistant.voiceNoteSend', 'Send voice note')
      : t('assistant.voiceNoteStart', 'Record a voice note');

  return (
    <View style={s.row}>
      {recording && (
        <>
          <TouchableOpacity onPress={cancel} style={s.btn} hitSlop={SLOP} accessibilityRole="button"
            accessibilityLabel={t('assistant.voiceNoteCancel', 'Cancel voice note')} testID="assistant-voice-note-cancel">
            <Icon name="X" size={16} color="#A1A1AA" />
          </TouchableOpacity>
          <View style={s.timer} accessibilityLiveRegion="polite">
            <View style={s.dot} />
            <Text style={s.time}>{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</Text>
          </View>
        </>
      )}
      {working && <Text style={s.working} numberOfLines={1}>{label}</Text>}
      <Pressable testID="assistant-voice-note" accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ busy: working, selected: recording, disabled: (disabled && !recording) || working }}
        disabled={(disabled && !recording) || working}
        delayLongPress={380}
        onLongPress={onPressIn}
        onPress={recording || locked ? onPressIn : undefined}
        onAccessibilityTap={onPressIn}
        onPressOut={onPressOut} hitSlop={SLOP}
        style={({ pressed }) => [s.btn, pressed && s.pressed, disabled && !recording && s.disabled]}>
        {/* The wash sits on an inner View so the control repaint leaves it alone. */}
        <View style={[s.fill, recording && s.fillLive]}>
          {working
            ? <ActivityIndicator size="small" color="#A1A1AA" />
            : recording
              ? <View style={s.stop} />
              : <Icon name="Mic" size={18} color="#A1A1AA" />}
        </View>
      </Pressable>
    </View>
  );
}

const SLOP = { top: 4, bottom: 4, left: 4, right: 4 };

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  btn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  fill: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  fillLive: { backgroundColor: 'hsla(0, 84%, 60%, 0.16)' },
  stop: { width: 12, height: 12, borderRadius: 3, backgroundColor: 'hsl(0, 84%, 60%)' },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.45 },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: 'hsl(0, 84%, 60%)' },
  time: { color: '#E4E4E7', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  working: { color: '#A1A1AA', fontSize: 13, paddingRight: 4, flexShrink: 1 },
});
