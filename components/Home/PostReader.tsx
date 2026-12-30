import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useUser } from '../../context/AuthContext';
import { findVoice, getSpeechEngine } from '../../hooks/useVoiceDub';
import { ensureAiConsent } from '../../libs/ai-consent';
import { articlePlainText } from '../../libs/article';
import { releaseAudioFocus, requestAudioFocus } from '../../libs/audioFocus';
import { chatLineMatchesLanguage } from '../../libs/chat-language-hint';
import { readingChunks, usePostReading } from '../../libs/post-listen';
import { toastError } from '../../libs/toast';
import { getUserLanguage, translateText } from '../../services/translation.service';
import Icon from '../ui/Icon';
import FloatingBarSurface from '../ui/FloatingBarSurface';

export default function PostReader() {
  const user = useUser();
  const { reading, setReading } = usePostReading(user?.address || user?.walletAddress);
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const toggle = useRef<(() => void) | null>(null);
  const stopped = useRef(Promise.resolve());
  const [state, setState] = useState<'loading' | 'playing' | 'paused'>('loading');

  useEffect(() => {
    const speech = getSpeechEngine();
    if (!reading || !speech) return;
    const language = getUserLanguage();
    let disposed = false;
    let playing = false;
    let generation = 0;
    let index = 0;
    let voice: string | undefined;
    const lines: string[] = [];
    setState('loading');
    const close = () => setReading(previous => previous === reading ? null : previous);
    const fail = () => {
      if (disposed) return;
      toastError(t('postOptions.listenError', 'Could not read this post aloud.'));
      close();
    };

    // Android has no native pause. Resume at the current sentence on both
    // platforms, and wait for the previous stop before starting a new line.
    const pause = () => {
      if (!playing) return;
      playing = false;
      generation++;
      releaseAudioFocus(pause);
      stopped.current = speech.stop().catch(() => {});
      if (!disposed) setState('paused');
    };
    const speak = async () => {
      if (disposed) return;
      if (index === lines.length) { close(); return; }
      playing = true;
      requestAudioFocus(pause);
      const turn = ++generation;
      await stopped.current;
      if (disposed || turn !== generation) return;
      setState('playing');
      speech.speak(lines[index], {
        language, voice,
        onDone: () => {
          if (turn !== generation) return;
          index++;
          void speak().catch(fail);
        },
        onStopped: () => { if (turn === generation) close(); },
        onError: () => { if (turn === generation) fail(); },
      });
    };

    const prepare = async () => {
      const selected = await findVoice(language);
      if (disposed) return;
      if (selected === null) { fail(); return; }
      voice = selected?.identifier;
      const text = articlePlainText(reading.text).replace(/https?:\/\/\S+/g, ' ');
      for (const part of readingChunks(text)) {
        let translated = part;
        if (!chatLineMatchesLanguage(part, language)) {
          if (!(await ensureAiConsent())) { close(); return; }
          if (disposed) return;
          const result = await translateText(part, language);
          if (disposed) return;
          translated = result.translatedText;
        }
        for (const sentence of translated.match(/[^.!?。？！]+[.!?。？！]*/g) ?? []) {
          lines.push(...readingChunks(sentence, 220));
        }
      }
      if (!lines.length) { fail(); return; }
      toggle.current = () => playing ? pause() : void speak().catch(fail);
      if (AppState.currentState === 'active') await speak();
      else setState('paused');
    };

    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active') pause();
    });
    void prepare().catch(fail);
    return () => {
      disposed = true;
      toggle.current = null;
      subscription.remove();
      pause();
    };
  }, [reading, setReading, t]);

  if (!reading) return null;
  // Written dark: System Light's colour pass turns these around.
  const ink = '#ffffff';
  const playing = state === 'playing';
  return (
    <View style={[styles.bar, { bottom: 80 + bottom, backgroundColor: '#19191d', borderColor: '#404045' }]}>
      <FloatingBarSurface radius={16} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? t('audioPost.pause', 'Pause') : t('audioPost.play', 'Play')}
        onPress={() => toggle.current?.()}
        disabled={state === 'loading'}
        style={styles.button}
      >
        {state === 'loading' ? <ActivityIndicator color={ink} /> : <Icon name={playing ? 'Pause' : 'Play'} size={20} color={ink} />}
      </Pressable>
      <Text numberOfLines={1} style={{ flex: 1, color: ink }}>
        {state === 'loading' ? t('common.translating', 'Translating…') : reading.text.slice(0, 100)}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setReading(null)} style={styles.button}>
        <Icon name="X" size={20} color={ink} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', alignSelf: 'center', width: '92%', maxWidth: 400, zIndex: 100, flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden', padding: 4 },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
