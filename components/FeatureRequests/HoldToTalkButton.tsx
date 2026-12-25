import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import * as FileSystem from 'expo-file-system/legacy';
import { Haptics } from '../../libs/haptics';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder';
import { runCreatorAudio } from '../../services/creator-audio.service';
import { enhanceText } from '../../services/ai.service';
import { keepsMeaning, tidyDictationLocally } from '../../libs/dictationTidy';
import { toastError } from '../../libs/toast';
import Icon from '../ui/Icon';

type Props = {
  wallet?: string;
  /** Gets the tidy text once the take is written up. */
  onText: (text: string) => void;
  disabled?: boolean;
  /** Runs instead of recording, e.g. to open sign-in. Return true to stop. */
  beforeStart?: () => boolean;
};

export default function HoldToTalkButton(props: Props) {
  const focused = useIsFocused();
  return focused ? <HoldToTalkControl {...props} /> : null;
}

type DictationOpts = Pick<Props, 'wallet' | 'onText' | 'disabled' | 'beforeStart'>;

/**
 * Tap the mic, talk, tap again: the take is written up as tidy text and
 * handed to `onText`. Nothing is recorded as a voice note or sent.
 */
export function useDictation({ wallet, onText, disabled, beforeStart }: DictationOpts) {
  const { t } = useTranslation();
  const [working, setWorking] = useState(false);
  const [locked, setLocked] = useState(false);
  const mounted = useRef(true);
  const latest = useRef(onText);
  latest.current = onText;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const recorder = useVoiceRecorder({
    maxDurationMs: 120_000,
    onCancel: () => { if (mounted.current) setLocked(false); },
    onRecordingComplete: async ({ uri, mimeType }) => {
      setLocked(false);
      setWorking(true);
      try {
        const info = await FileSystem.getInfoAsync(uri);
        if (!info.exists) throw new Error(t('creator.audioNeedsFile'));
        const { transcript } = await runCreatorAudio('', {
          task: 'transcribe', plainDictation: true,
          media: { uri, mimeType, size: info.size, name: 'dictation.m4a' },
        }, wallet);
        const spoken = tidyDictationLocally(transcript ?? '');
        if (!spoken) throw new Error(t('creator.audioNoSpeech'));
        let text = spoken;
        try {
          const better = await enhanceText(spoken, 'grammar');
          if (keepsMeaning(spoken, better)) text = better;
        } catch { /* The spoken words are already clean enough to keep. */ }
        if (mounted.current) latest.current(text);
      } catch (error) {
        if (mounted.current) toastError(error instanceof Error ? error.message : t('copy.ccb684944295'));
      } finally {
        if (mounted.current) setWorking(false);
        await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      }
    },
  });

  const recording = recorder.isRecording;
  // Keep the page from swiping back while a take is running.
  const navigation = useNavigation<any>();
  const engaged = recording || locked;
  useEffect(() => {
    if (!engaged) return;
    navigation.setOptions({ gestureEnabled: false });
    return () => navigation.setOptions({ gestureEnabled: true });
  }, [engaged, navigation]);
  // Tap to start, tap again to stop. Holding lost the touch to the screen's
  // swipe-back gesture: the take stopped and the page slid toward the last one.
  const toggle = () => {
    if (disabled && !recording && !locked) return;
    if (working || recorder.isStopping) return;
    if (recording || locked) {
      if (recorder.isRecording) void recorder.stopRecording();
      else void recorder.cancelRecording();
      setLocked(false);
      return;
    }
    if (beforeStart?.()) return;
    setLocked(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void recorder.startRecording();
  };

  return { recording, locked, working, seconds: Math.floor(recorder.elapsedMs / 1000), toggle };
}

function HoldToTalkControl({ wallet, onText, disabled, beforeStart }: Props) {
  const { t } = useTranslation();
  const { recording, locked, working, seconds, toggle } = useDictation({ wallet, onText, disabled, beforeStart });

  const label = working
    ? t('features.voiceWorking', 'Writing it up…')
    : recording || locked
      ? t('features.voiceTapDone', 'Tap when done')
      : t('copy.a7c1e0f4b2d9', 'Tap to talk');

  return (
    <Pressable testID="request-hold-to-talk" accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ busy: working, selected: recording }}
      disabled={(disabled && !recording && !locked) || working}
      onPress={toggle} hitSlop={6}
      style={(disabled && !recording) ? styles.disabled : undefined}>
      <View style={[styles.pill, recording && styles.pillLive]}>
        {working
          ? <ActivityIndicator color="#A1A1AA" size="small" />
          : recording
            ? <View style={styles.dot} />
            : <Icon name="Mic" size={16} color="#A1A1AA" />}
        <Text style={[styles.text, recording && styles.textLive]} numberOfLines={1}>{label}</Text>
        {recording && <Text style={[styles.text, styles.textLive]}>{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1, borderColor: 'transparent' },
  pillLive: { backgroundColor: 'hsla(0, 84%, 60%, 0.15)', borderColor: 'hsla(0, 84%, 60%, 0.45)' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#EF4444', marginHorizontal: 4 },
  text: { color: '#A1A1AA', fontSize: 14, fontWeight: '500' },
  textLive: { color: '#F87171', fontVariant: ['tabular-nums'] },
  disabled: { opacity: 0.5 },
});
