import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Avatar from '../../common/Avatar';
import NameBadge from '../../common/NameBadge';
import VoiceNotePlayer from '../../Comments/VoiceNotePlayer';
import TipVoiceNote from '../../Tip/TipVoiceNote';
import Icon from '../../ui/Icon';
import { KitButton } from '../../page/PageKit';
import { getAvatarUrl } from '../../../libs/misc';
import { personName } from '../../../libs/person-name';
import type { TipVoiceClip } from '../../../libs/tipVoice';
import { pokerSay, pokerSayVoice, pokerVoiceUrl, type PokerTable } from '../../../services/poker.service';
import type { useBadges } from './PokerFelt';
import { STICKERS, stickerText } from './words';

const VOICE_SECONDS = 15;
/** The last lines only: the page scrolls, the list in it does not. */
const SHOWN = 12;
type Run = (work: () => Promise<unknown>) => Promise<boolean>;

/** The four things to shout across the table. */
export function PokerStickers({ id, busy, run }: { id: string; busy: boolean; run: Run }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {STICKERS.map((sticker) => <KitButton key={sticker} fit variant="quiet" style={{ flexGrow: 1, flexShrink: 1 }} disabled={busy} onPress={() => void run(() => pokerSay(id, { sticker }))} label={stickerText(t, sticker)} />)}
    </View>
  );
}

export default function PokerChat({ table, busy, run, badgeOf }: { table: PokerTable; busy: boolean; run: Run; badgeOf: ReturnType<typeof useBadges> }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [voice, setVoice] = useState(false);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<TipVoiceClip | null>(null);

  const send = async () => {
    if (voice) {
      if (clip && await run(() => pokerSayVoice(table.id, clip))) { setClip(null); setVoice(false); }
      return;
    }
    const said = text.trim();
    if (said && await run(() => pokerSay(table.id, { text: said }))) setText('');
  };
  const key = (icon: 'X' | 'Send' | 'Mic', label: string, onPress: () => void, disabled = false) => (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.key, { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={20} color="#FFFFFF" />
    </Pressable>
  );

  return (
    <View style={{ gap: 12 }}>
      {table.chat.slice(-SHOWN).map((line) => (
        <View key={line.id} style={styles.line}>
          <Avatar uri={getAvatarUrl(line.person?.avatarImageUrl, 28)} size={28} name={personName(line.person, '')} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.who} numberOfLines={1}>{personName(line.person, '')}</Text>
              <NameBadge address={line.by} badge={badgeOf(line.by)} size={12} lineHeight={16} />
            </View>
            {line.kind === 'voice'
              ? <VoiceNotePlayer audioUrl={pokerVoiceUrl(line.id)} duration={line.seconds} compact />
              : <Text style={[styles.said, line.kind === 'sticker' && { fontWeight: '700' }]}>{line.kind === 'sticker' ? stickerText(t, line.text) : line.text}</Text>}
          </View>
        </View>
      ))}
      {table.mySeat !== null ? (
        <View style={styles.field}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {voice ? <TipVoiceNote clip={clip} onClip={setClip} maxSeconds={VOICE_SECONDS} disabled={busy} onRecording={setRecording} /> : (
              <TextInput value={text} onChangeText={setText} maxLength={200} onSubmitEditing={() => void send()} returnKeyType="send" submitBehavior="submit"
                accessibilityLabel={t('games.poker.message')} placeholder={t('games.poker.message')} placeholderTextColor="#A1A1AA" style={styles.input} />
            )}
          </View>
          {voice && !clip ? (recording ? null : key('X', t('common.close'), () => setVoice(false)))
            : voice || text.trim() ? key('Send', t('dm.send'), () => void send(), busy)
              : key('Mic', t('games.poker.voice'), () => setVoice(true))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  who: { color: '#A1A1AA', fontSize: 12, lineHeight: 16, fontWeight: '600', flexShrink: 1 },
  said: { color: '#FFFFFF', fontSize: 14, lineHeight: 19 },
  field: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 12, paddingStart: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.06)' },
  input: { color: '#FFFFFF', fontSize: 14, minHeight: 44, paddingVertical: 8 },
  key: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
