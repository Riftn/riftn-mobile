/**
 * The way in to the arcade shooter's online play (native): quick match, a
 * private room to share, or solo. Shown before the game's WebView is mounted,
 * because the room's seed is part of the game's address. Mirrors the web app's
 * `ArenaLobby`.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { formatCount } from '../../libs/format-count';
import { shareWithRef } from '../../libs/shareRef';
import { KeepDarkScope } from '../../libs/jsx/tone';
import {
  arenaInviteLink, cleanRoomCode, fetchArenaBoard,
  type ArenaBoard, type ArenaChoice, type ArenaError, type ArenaRoomInfo, type ArenaStatus,
} from '../../libs/arena-session';

interface Props {
  slug: string;
  title: string;
  art: string;
  /** Two players on the same side (Street Slayer) rather than free for all. */
  coop?: boolean;
  signedIn: boolean;
  invitedTo: string | null;
  choice: ArenaChoice | null;
  status: ArenaStatus;
  error: ArenaError;
  room: ArenaRoomInfo | null;
  onChoose: (choice: ArenaChoice | null) => void;
  onSolo: () => void;
  onEnter: () => void;
  onSignIn: () => void;
}

function LobbyButton({ label, onPress, primary, busy, disabled, icon }: {
  label: string; onPress: () => void; primary?: boolean; busy?: boolean; disabled?: boolean; icon?: string;
}) {
  const ink = primary ? '#0B0B0C' : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed }) => ({ opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}
    >
      <View style={[styles.button, primary ? styles.buttonPrimary : styles.buttonQuiet]}>
        {busy ? <ActivityIndicator size="small" color={ink} /> : icon ? <Icon name={icon as never} size={16} color={ink} /> : null}
        <Text numberOfLines={1} style={[styles.buttonLabel, { color: ink }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

export function ArenaLobby({
  slug, title, art, coop = false, signedIn, invitedTo, choice, status, error, room, onChoose, onSolo, onEnter, onSignIn,
}: Props) {
  const { t } = useTranslation();
  const [board, setBoard] = useState<ArenaBoard | null>(null);
  const [friend, setFriend] = useState(Boolean(invitedTo));
  const [code, setCode] = useState(invitedTo ?? '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const stop = new AbortController();
    // Co-op has no kills to rank.
    if (!coop) fetchArenaBoard(stop.signal).then(setBoard).catch(() => undefined);
    return () => stop.abort();
  }, [coop]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const busy = status === 'connecting';
  const hosting = choice?.mode === 'private' && room?.private && !invitedTo;
  const link = room ? arenaInviteLink(slug, room.code) : '';
  const typed = cleanRoomCode(code);

  const copy = () => {
    Clipboard.setStringAsync(link).then(() => setCopied(true)).catch(() => undefined);
  };
  const share = () => {
    const text = coop ? t('arena.coopInviteText', { title }) : t('arena.inviteText', { title });
    void shareWithRef({ url: link, message: `${text} ${link}` }).catch(() => undefined);
  };

  const problem =
    error === 'full' ? t('arena.errorFull')
      : error === 'signin' ? t('arena.errorSignIn')
        : error ? t('arena.errorFailed')
          : '';

  // The game's stage is black on every theme, so a light theme must not turn
  // this white text dark.
  return (
    <KeepDarkScope>
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Image source={art} style={styles.art} contentFit="cover" accessibilityElementsHidden importantForAccessibility="no" />
      <View style={styles.artShade} pointerEvents="none" />

      <View style={styles.head}>
        <Text style={styles.kicker}>{coop ? t('arena.coopKicker') : t('arena.kicker')}</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>
          {coop
            ? t('arena.coopPitch')
            : board && board.online.players > 0
            ? t('arena.onlineNow', { count: board.online.players, shown: formatCount(board.online.players) })
            : t('arena.beFirst')}
        </Text>
      </View>

      <View style={styles.card}>
        {hosting && room ? (
          <>
            <Text style={styles.label}>{t('arena.yourRoom')}</Text>
            <Text style={styles.roomCode} selectable>{room.code}</Text>
            <Text style={styles.body}>{coop ? t('arena.coopInviteHint') : t('arena.inviteHint')}</Text>
            <Text style={styles.link} numberOfLines={1} selectable>{link.replace(/^https:\/\//, '')}</Text>
            <View style={styles.row}>
              <View style={styles.grow}>
                <LobbyButton label={copied ? t('arena.copied') : t('arena.copyLink')} icon={copied ? 'Check' : 'Copy'} onPress={copy} />
              </View>
              <View style={styles.grow}>
                <LobbyButton label={t('arena.share')} icon="Share2" onPress={share} />
              </View>
            </View>
            <LobbyButton primary label={coop ? t('arena.coopEnter') : t('arena.enter')} onPress={onEnter} />
            <LobbyButton label={t('arena.back')} onPress={() => onChoose(null)} />
          </>
        ) : !signedIn ? (
          <>
            <Text style={styles.body}>
              {invitedTo ? t('arena.signInInvite', { code: invitedTo }) : coop ? t('arena.coopSignInPitch') : t('arena.signInPitch')}
            </Text>
            <LobbyButton primary label={t('arena.signIn')} onPress={onSignIn} />
            <LobbyButton label={t('arena.solo')} icon="User" onPress={onSolo} />
          </>
        ) : friend ? (
          <>
            <Text style={styles.label}>{t('arena.friendTitle')}</Text>
            <LobbyButton
              primary
              busy={busy && choice?.mode === 'private' && !choice.code}
              disabled={busy}
              label={t('arena.createRoom')}
              onPress={() => onChoose({ mode: 'private' })}
            />
            <View style={styles.row}>
              <TextInput
                value={code}
                onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
                placeholder={t('arena.codePlaceholder')}
                placeholderTextColor="#71717A"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={8}
                style={styles.input}
                accessibilityLabel={t('arena.codePlaceholder')}
              />
              <View style={styles.joinWrap}>
                <LobbyButton
                  label={t('arena.join')}
                  busy={busy && choice?.mode === 'private' && Boolean(choice.code)}
                  disabled={!typed || busy}
                  onPress={() => typed && onChoose({ mode: 'private', code: typed })}
                />
              </View>
            </View>
            <LobbyButton label={t('arena.back')} disabled={busy} onPress={() => { setFriend(false); onChoose(null); }} />
          </>
        ) : (
          <>
            <LobbyButton
              primary
              busy={busy && choice?.mode === 'quick'}
              disabled={busy}
              icon="Zap"
              label={
                busy && choice?.mode === 'quick'
                  ? coop ? t('arena.coopFinding') : t('arena.finding')
                  : coop ? t('arena.coopQuick') : t('arena.quick')
              }
              onPress={() => onChoose({ mode: 'quick' })}
            />
            <LobbyButton label={t('arena.friend')} icon="Users" disabled={busy} onPress={() => setFriend(true)} />
            <LobbyButton label={t('arena.solo')} icon="User" disabled={busy} onPress={onSolo} />
          </>
        )}
        {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
        <Text style={styles.note}>{coop ? t('arena.coopNote') : t('arena.loadNote')}</Text>
      </View>

      {coop ? (
        <View style={styles.card}>
          <Text style={styles.label}>{t('arena.coopHowTitle')}</Text>
          {[t('arena.coopHow1'), t('arena.coopHow2'), t('arena.coopHow3')].map((line) => (
            <View key={line} style={styles.boardRow}>
              <Text style={styles.player}>{line}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.label}>{t('arena.topPlayers')}</Text>
          {board && board.top.length > 0 ? (
            board.top.slice(0, 10).map((row, i) => (
              <View key={`${row.username ?? row.name}-${i}`} style={styles.boardRow}>
                <Text style={styles.rank}>{row.rank ?? i + 1}</Text>
                <Text style={styles.player} numberOfLines={1}>{row.name}</Text>
                <Text style={styles.kills}>{t('arena.kills', { count: row.kills, shown: formatCount(row.kills) })}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.body}>{t('arena.noScores')}</Text>
          )}
        </View>
      )}
    </ScrollView>
    </KeepDarkScope>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  content: { paddingHorizontal: 12, paddingTop: 96, paddingBottom: 24, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  art: { position: 'absolute', top: 0, left: -12, right: -12, height: 260, opacity: 0.5 },
  artShade: { position: 'absolute', top: 130, left: -12, right: -12, height: 130, backgroundColor: 'hsla(0, 0%, 0%, 0.55)' },
  head: { paddingHorizontal: 4, gap: 4 },
  kicker: { color: '#FBBF24', fontSize: 11, fontWeight: '600', letterSpacing: 2.5, textTransform: 'uppercase' },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '700', lineHeight: 34 },
  sub: { color: '#D4D4D8', fontSize: 13, lineHeight: 18 },
  card: {
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'hsla(240, 6%, 5%, 1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'hsla(0, 0%, 100%, 0.14)',
  },
  label: { color: '#A1A1AA', fontSize: 11, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  body: { color: '#D4D4D8', fontSize: 13, lineHeight: 18 },
  note: { color: '#A1A1AA', fontSize: 12, lineHeight: 17 },
  problem: { color: '#FCA5A5', fontSize: 13, lineHeight: 18 },
  roomCode: { color: '#FFFFFF', fontSize: 30, fontWeight: '700', letterSpacing: 6, fontFamily: 'monospace' },
  link: {
    color: '#E4E4E7', fontSize: 13, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, overflow: 'hidden',
    backgroundColor: 'hsla(0, 0%, 100%, 0.06)',
  },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  grow: { flex: 1 },
  joinWrap: { minWidth: 96 },
  input: {
    flex: 1, height: 42, borderRadius: 10, paddingHorizontal: 12, color: '#FFFFFF', fontSize: 16, letterSpacing: 2,
    backgroundColor: 'hsla(0, 0%, 100%, 0.06)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'hsla(0, 0%, 100%, 0.16)',
  },
  button: { height: 42, borderRadius: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonPrimary: { backgroundColor: '#FFFFFF' },
  buttonQuiet: { backgroundColor: 'hsla(0, 0%, 100%, 0.06)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'hsla(0, 0%, 100%, 0.16)' },
  buttonLabel: { fontSize: 14, fontWeight: '600' },
  boardRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
    backgroundColor: 'hsla(0, 0%, 100%, 0.04)',
  },
  rank: { width: 20, color: '#A1A1AA', fontSize: 13, fontVariant: ['tabular-nums'] },
  player: { flex: 1, color: '#FFFFFF', fontSize: 14 },
  kills: { color: '#D4D4D8', fontSize: 13, fontVariant: ['tabular-nums'] },
});

export default ArenaLobby;
