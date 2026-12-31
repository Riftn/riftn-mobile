/**
 * The voice control over an online arcade game: a mic you tap to leave open
 * or hold to talk, and who is in voice (who is talking, how well you can hear
 * them, mute one). The talking is in libs/game-voice; this only draws it.
 * Mirrors the web app's GameVoiceBar. Sits over the game, so it stays dark in
 * every theme.
 */
import React, { useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { formatCount } from '../../libs/format-count';
import { KeepDarkScope } from '../../libs/jsx/tone';
import { gameVoice, type VoicePerson } from '../../libs/game-voice';

/** A press longer than this is push-to-talk; shorter is a tap that toggles the mic. */
const HOLD_MS = 280;
const GREEN = 'hsla(158, 64%, 52%, 1)';

function Meter({ gain }: { gain: number }) {
  const bars = gain <= 0.02 ? 0 : gain < 0.35 ? 1 : gain < 0.75 ? 2 : 3;
  return (
    <View style={styles.meter}>
      {[1, 2, 3].map((n) => (
        <View
          key={n}
          style={[styles.bar, { height: 4 + n * 3, backgroundColor: n <= bars ? 'hsla(0, 0%, 100%, 1)' : 'hsla(0, 0%, 100%, 0.2)' }]}
        />
      ))}
    </View>
  );
}

function PersonRow({ p }: { p: VoicePerson }) {
  const { t } = useTranslation();
  const status = !p.here
    ? t('arcade.voice.notInVoice', { defaultValue: 'Not in voice' })
    : p.muted
      ? t('arcade.voice.mutedByYou', { defaultValue: 'Muted' })
      : p.speaking
        ? t('arcade.voice.talking', { defaultValue: 'Talking' })
        : p.gain <= 0.02
          ? t('arcade.voice.tooFar', { defaultValue: 'Too far to hear' })
          : '';
  return (
    <View style={styles.row}>
      <View style={[styles.avatar, p.speaking && !p.muted && styles.avatarTalking]}>
        <Text style={styles.avatarText}>{(p.name || '?').replace(/^@/, '').slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
        {status ? <Text style={styles.status} numberOfLines={1}>{status}</Text> : null}
      </View>
      {p.here && !p.muted ? <Meter gain={p.gain} /> : null}
      <Pressable
        onPress={() => gameVoice.toggleMute(p.uid)}
        accessibilityRole="button"
        accessibilityState={{ selected: p.muted }}
        accessibilityLabel={
          p.muted
            ? t('arcade.voice.unmutePlayer', { defaultValue: 'Unmute {{name}}', name: p.name })
            : t('arcade.voice.mutePlayer', { defaultValue: 'Mute {{name}}', name: p.name })
        }
        hitSlop={6}
        style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
      >
        <View style={[styles.muteBtn, p.muted && styles.muteBtnOn]}>
          <Icon name={p.muted ? 'VolumeX' : 'Volume2'} size={16} color={p.muted ? 'hsla(0, 94%, 82%, 1)' : 'hsla(0, 0%, 100%, 1)'} />
        </View>
      </Pressable>
    </View>
  );
}

export function GameVoiceBar({ style, onSignIn }: { style?: StyleProp<ViewStyle>; onSignIn?: () => void }) {
  const { t } = useTranslation();
  const v = useSyncExternalStore(gameVoice.subscribe, gameVoice.getState, gameVoice.getState);
  const [open, setOpen] = useState(false);
  const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; held: boolean }>({ timer: null, held: false });

  if (v.phase === 'off') return null;

  const ready = v.phase === 'on';
  const inVoice = v.people.filter((p) => p.here).length + (ready ? 1 : 0);
  const anyoneTalking = v.people.some((p) => p.speaking && !p.muted);

  const onPressIn = () => {
    if (!ready) return;
    press.current.held = false;
    press.current.timer = setTimeout(() => {
      press.current.timer = null;
      press.current.held = true;
      void gameVoice.holdStart();
    }, HOLD_MS);
  };
  const onPressOut = () => {
    if (!ready) {
      if (v.phase === 'guest') onSignIn?.();
      else if (v.phase === 'failed') gameVoice.reconnect();
      else if (v.phase === 'soon') setOpen(true);
      return;
    }
    if (press.current.timer) {
      clearTimeout(press.current.timer);
      press.current.timer = null;
      void gameVoice.toggleMic();
      return;
    }
    if (press.current.held) {
      press.current.held = false;
      gameVoice.holdEnd();
    }
  };

  const modeLine =
    v.mode === 'near'
      ? t('arcade.voice.nearby', { defaultValue: 'Players near you can hear you' })
      : t('arcade.voice.everyone', { defaultValue: 'Everyone in the room can hear you' });
  const note =
    v.phase === 'guest'
      ? t('arcade.voice.signIn', { defaultValue: 'Sign in to use voice' })
      : v.phase === 'soon'
        ? t('arcade.voice.soon', { defaultValue: 'Voice chat switches on soon' })
        : v.phase === 'failed'
          ? t('arcade.voice.failed', { defaultValue: 'Voice could not connect. Tap the mic to try again.' })
          : v.phase === 'connecting'
            ? t('arcade.voice.joining', { defaultValue: 'Joining voice…' })
            : v.micBlocked
              ? t('arcade.voice.micBlockedApp', { defaultValue: 'Allow Riftn to use the microphone in your phone settings' })
              : '';
  const micLabel = v.live
    ? t('arcade.voice.micOn', { defaultValue: 'Mic on' })
    : t('arcade.voice.micOff', { defaultValue: 'Mic off' });

  return (
    <KeepDarkScope>
      <View style={[styles.wrap, style]} pointerEvents="box-none">
        <View style={styles.pill}>
          <Pressable
            onPressIn={onPressIn}
            onPressOut={onPressOut}
            accessibilityRole="button"
            accessibilityState={{ selected: v.live }}
            accessibilityLabel={ready ? micLabel : note || micLabel}
            style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
          >
            <View style={[styles.micBtn, v.live && styles.micBtnLive, v.live && v.speaking && styles.micBtnTalking, !ready && v.phase !== 'connecting' && styles.dim]}>
              {v.phase === 'connecting' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Icon name={v.live ? 'Mic' : 'MicOff'} size={18} color={v.live ? '#111114' : '#FFFFFF'} />
              )}
            </View>
          </Pressable>
          <Pressable
            onPress={() => setOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={t('arcade.voice.people', { defaultValue: 'Voice chat' })}
            style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
          >
            <View style={styles.peopleBtn}>
              <Icon name="Users" size={16} color="#FFFFFF" />
              {ready ? <Text style={styles.count}>{formatCount(inVoice)}</Text> : null}
              {anyoneTalking ? <View style={styles.dot} /> : null}
            </View>
          </Pressable>
        </View>

        {open ? (
          <View style={styles.panel}>
            <Text style={styles.title}>{t('arcade.voice.people', { defaultValue: 'Voice chat' })}</Text>
            <Text style={styles.sub}>{ready ? modeLine : note}</Text>
            {ready && note ? <Text style={styles.warn}>{note}</Text> : null}
            {ready ? (
              v.people.length ? (
                <ScrollView style={styles.list} bounces={false}>
                  {v.people.map((p) => (
                    <PersonRow key={p.uid} p={p} />
                  ))}
                </ScrollView>
              ) : (
                <Text style={styles.empty}>{t('arcade.voice.empty', { defaultValue: 'Nobody else is here yet' })}</Text>
              )
            ) : null}
            {v.phase === 'guest' && onSignIn ? (
              <Pressable onPress={onSignIn} accessibilityRole="button" style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
                <View style={styles.signIn}>
                  <Text style={styles.signInText}>{t('arcade.voice.signInButton', { defaultValue: 'Sign in' })}</Text>
                </View>
              </Pressable>
            ) : null}
            {ready ? (
              <Text style={styles.hint}>
                {t('arcade.voice.hint', { defaultValue: 'Tap the mic to leave it on. Hold it to talk only while pressed.' })}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </KeepDarkScope>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'flex-end', gap: 8, zIndex: 30 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 40,
    padding: 4,
    borderRadius: 10,
    backgroundColor: 'hsla(0, 0%, 0%, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'hsla(0, 0%, 100%, 0.18)',
  },
  micBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  micBtnLive: { backgroundColor: 'hsla(0, 0%, 100%, 1)' },
  micBtnTalking: { borderWidth: 2, borderColor: GREEN },
  dim: { opacity: 0.6 },
  peopleBtn: { height: 32, minWidth: 32, paddingHorizontal: 8, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  count: { color: 'hsla(0, 0%, 100%, 1)', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dot: { position: 'absolute', right: 3, top: 3, width: 8, height: 8, borderRadius: 4, backgroundColor: GREEN },
  panel: {
    width: 272,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'hsla(240, 6%, 6%, 0.94)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'hsla(0, 0%, 100%, 0.16)',
  },
  title: { color: 'hsla(0, 0%, 100%, 1)', fontSize: 14, fontWeight: '600' },
  sub: { color: 'hsla(0, 0%, 100%, 0.72)', fontSize: 12, marginTop: 2, lineHeight: 16, fontWeight: '500' },
  warn: { color: 'hsla(45, 96%, 64%, 1)', fontSize: 12, marginTop: 4, lineHeight: 16, fontWeight: '500' },
  list: { marginTop: 8, maxHeight: 300 },
  empty: { color: 'hsla(0, 0%, 100%, 0.62)', fontSize: 12, marginTop: 12, fontWeight: '500' },
  row: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'hsla(0, 0%, 100%, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTalking: { borderWidth: 2, borderColor: GREEN },
  avatarText: { color: 'hsla(0, 0%, 100%, 1)', fontSize: 12, fontWeight: '600' },
  rowText: { flex: 1, minWidth: 0 },
  name: { color: 'hsla(0, 0%, 100%, 1)', fontSize: 13, fontWeight: '600' },
  status: { color: 'hsla(0, 0%, 100%, 0.62)', fontSize: 11, fontWeight: '500' },
  meter: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 12 },
  bar: { width: 3, borderRadius: 1 },
  muteBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'hsla(0, 0%, 100%, 0.07)',
  },
  muteBtnOn: { backgroundColor: 'hsla(0, 84%, 60%, 0.2)' },
  signIn: { marginTop: 12, height: 40, borderRadius: 10, backgroundColor: 'hsla(0, 0%, 100%, 1)', alignItems: 'center', justifyContent: 'center' },
  signInText: { color: '#111114', fontSize: 13, fontWeight: '600' },
  hint: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'hsla(0, 0%, 100%, 0.12)',
    color: 'hsla(0, 0%, 100%, 0.62)',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
  },
});
