import React, { useEffect, useState } from 'react';
import { Pressable, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import Avatar from '../common/Avatar';
import Icon, { type IconName } from '../ui/Icon';
import { buildCdnPath, getAvatarUrl } from '../../libs/misc';
import { isEncryptedContent } from '../../libs/dm-e2ee/crypto';
import { decryptMessageInPlace } from '../../libs/dm-e2ee/keys';
import type { DmMessage, DmUser } from '../../services/dm/dm.types';
import type { SavedMessage } from '../../services/dm/saved-messages';
import DehubLinkCard from '../common/DehubLinkCard';
import { findDehubLink, stripDehubLinkMatches } from '../../libs/dehub-links';
import { personName } from "../../libs/person-name";
import { cdnImage } from '../../libs/cdnImage';
import SmartImage from '../common/SmartImage';

const MUTED = '#A1A1AA';
/** Written dark: System Light's tone pass turns it to ink. */
const INK = '#FFFFFF';
const ICON_BTN = { width: 40, height: 40, alignItems: 'center' as const, justifyContent: 'center' as const };

const resolveUrl = (path: string) => (/^(https?:|file:|\/)/.test(path) ? path : buildCdnPath(path) ?? path);

const NOTHING: SavedMessage = { conversationId: '', messageId: '', message: null };

/** Opens an end-to-end encrypted line on this device, the same way the chat does. */
function useOpenedMessage(item: SavedMessage): DmMessage | null | undefined {
  const raw = item.message ?? null;
  const sealed = !item.self && !!raw && (isEncryptedContent(raw.content) || isEncryptedContent(raw.replyTo?.content));
  const [opened, setOpened] = useState<DmMessage | null | undefined>(sealed ? undefined : raw);
  useEffect(() => {
    if (!sealed || !raw) { setOpened(raw); return; }
    let live = true;
    decryptMessageInPlace(raw, item.peer)
      .catch(() => ({ ...raw, content: '', encrypted: true, undecryptable: true }))
      .then(msg => { if (live) setOpened(msg); });
    return () => { live = false; };
  }, [raw, sealed, item.peer]);
  // Saved text uses the regular message renderer, including post previews.
  return item.self && raw ? { ...raw, msgType: 'msg' } : opened;
}

function duration(seconds: number | null | undefined) {
  const s = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function Note({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name={icon} size={16} color="#D4D4D8" />
      <Text style={{ color: '#D4D4D8', fontSize: 14, flexShrink: 1 }}>{text}</Text>
    </View>
  );
}

function VideoTile({ poster, round = 8 }: { poster?: string; round?: number }) {
  return (
    <View style={{ width: 200, height: 140, borderRadius: round, overflow: 'hidden', backgroundColor: '#000' }}>
      {!!poster && <Image source={{ uri: poster }} style={{ width: '100%', height: '100%' }} contentFit="cover" blurRadius={poster.startsWith('data:') ? 12 : 0} />}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="Play" size={28} color="#FFFFFF" />
      </View>
    </View>
  );
}

/** A folder's newest saved message in one glance: its picture (never a locked or sealed one) and a line of words. */
export function useSavedGist(item: SavedMessage | undefined): { image?: string; text: string } {
  const { t } = useTranslation();
  const message = useOpenedMessage(item ?? NOTHING);
  if (!item || !message) return { text: '' };
  if (message.undecryptable) return { text: t('savedFolders.encrypted', { defaultValue: 'Encrypted message. Open the chat to read it' }) };
  if (message.lock && !message.lock.unlocked && !message.lock.mine) return { text: t('savedFolders.locked', { defaultValue: 'Locked. Open the chat to unlock it' }) };
  const words = message.content?.trim().replace(/\s+/g, ' ');
  if (message.msgType === 'voice') return { text: `${t('savedFolders.voice', { defaultValue: 'Voice message' })} · ${duration(message.voiceDuration)}` };
  if (message.msgType === 'poll' && message.poll) return { text: message.poll.question || t('savedFolders.poll', { defaultValue: 'Poll' }) };
  const media = message.encMedia ? undefined : message.lock?.mediaUrl ? { ...message.mediaUrls?.[0], url: message.lock.mediaUrl } : message.mediaUrls?.[0];
  const picture = media && (media.type === 'image' || media.type === 'gif' || message.msgType === 'gif');
  const kind = message.encMedia?.kind ?? media?.type;
  const url = picture ? resolveUrl(media.url) : undefined;
  return {
    image: url && media?.type === 'image' ? cdnImage(url, { width: 48 }) : url,
    text: words || (picture || kind === 'image' ? t('dm.photo', { defaultValue: 'Photo' }) : kind === 'video' ? t('dm.video', { defaultValue: 'Video' })
      : kind === 'audio' ? t('savedFolders.voice', { defaultValue: 'Voice message' }) : kind ? t('savedFolders.file', { defaultValue: 'File' }) : ''),
  };
}

/** What a saved line holds, drawn like its chat bubble (photos, video, voice, file, text). */
function LineBody({ message, onLongPress }: { message: DmMessage; onLongPress: () => void }) {
  const { t } = useTranslation();
  const media = message.mediaUrls || [];
  let text = message.content?.trim();
  let body: React.ReactNode = null;
  if (message.undecryptable) {
    body = <Note icon="Lock" text={t('savedFolders.encrypted', { defaultValue: 'Encrypted message. Open the chat to read it' })} />;
  } else if (message.lock && !message.lock.unlocked && !message.lock.mine) {
    body = <Note icon="Lock" text={t('savedFolders.locked', { defaultValue: 'Locked. Open the chat to unlock it' })} />;
  } else if (message.encMedia) {
    const kind = message.encMedia.kind;
    body = kind === 'video' ? <VideoTile poster={message.encMedia.thumb} />
      : kind === 'image' ? (
        <View style={{ width: 160, height: 160, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' }}>
          {!!message.encMedia.thumb && <Image source={{ uri: message.encMedia.thumb }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" blurRadius={12} />}
          <Icon name="Lock" size={20} color="#FFFFFF" />
        </View>
      )
      : <Note icon={kind === 'audio' ? 'Mic' : 'FileText'} text={kind === 'audio' ? t('savedFolders.voice', { defaultValue: 'Voice message' }) : t('savedFolders.file', { defaultValue: 'File' })} />;
  } else if (message.msgType === 'voice') {
    body = <Note icon="Mic" text={`${t('savedFolders.voice', { defaultValue: 'Voice message' })} · ${duration(message.voiceDuration)}`} />;
  } else if (message.msgType === 'poll' && message.poll) {
    body = <Note icon="BarChart3" text={message.poll.question || t('savedFolders.poll', { defaultValue: 'Poll' })} />;
  } else if (media.length && (message.msgType === 'media' || message.msgType === 'gif')) {
    const shown = message.lock?.mediaUrl ? [{ ...media[0], url: message.lock.mediaUrl }] : media;
    const many = shown.length > 1;
    body = (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, maxWidth: 240 }}>
        {shown.slice(0, 4).map((m, i) => {
          const url = resolveUrl(m.url);
          if (m.type === 'video') return <VideoTile key={i} poster={message.lock?.previewUrl ? resolveUrl(message.lock.previewUrl) : undefined} />;
          if (m.type === 'image' || m.type === 'gif' || message.msgType === 'gif') {
            return <SmartImage key={i} source={{ uri: m.type === 'image' ? cdnImage(url, { width: many ? 118 : 220 }) : url }} style={{ width: many ? 118 : 220, height: many ? 118 : 220, borderRadius: 8 }} contentFit="cover" />;
          }
          return <Note key={i} icon="FileText" text={m.name || t('savedFolders.file', { defaultValue: 'File' })} />;
        })}
      </View>
    );
  } else if (text && !media.length && (message.msgType ?? 'msg') === 'msg') {
    const link = findDehubLink(text);
    if (link?.kind === 'post') {
      body = <DehubLinkCard link={link} isMine={message.author === 'me'} inBubble onLongPress={onLongPress} />;
      text = stripDehubLinkMatches(text, [link]).trim();
    }
  }
  return <>
    {body}
    {!!text && !message.undecryptable && <Text style={{ color: INK, fontSize: 14, lineHeight: 19, marginTop: body ? 6 : 0 }}>{text}</Text>}
  </>;
}

/**
 * One saved message, laid out like a line in a chat: avatar, name, time, bubble.
 * Tapping does nothing (so reading never throws you into the chat); the ⋯ or a
 * long-press opens its menu with Open in chat, Copy text, Pin, Move, Remove.
 * `onMenu` gets the line's readable text, for Copy text.
 */
export default function SavedMessageLine({ item, pinned = false, onMenu }: {
  item: SavedMessage;
  pinned?: boolean;
  onMenu: (text: string, gone: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const message = useOpenedMessage(item);
  const sentAt = new Date(message?.createdAt || parseInt(item.messageId.slice(0, 8), 16) * 1000)
    .toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  const mine = message?.author === 'me';
  const sender = message && typeof message.sender === 'object' ? message.sender as DmUser : null;
  const name = mine ? t('savedFolders.you', { defaultValue: 'You' })
    : personName(sender);
  const text = message && !message.undecryptable ? message.content?.trim() || '' : '';
  const openMenu = () => onMenu(text, message === null);
  const actions = (
    <TouchableOpacity testID="saved-line-menu" accessibilityRole="button" accessibilityLabel={t('savedFolders.messageOptions', { defaultValue: 'Message options' })}
      style={[ICON_BTN, { alignSelf: 'center' }]} onPress={openMenu}>
      <Icon name="Ellipsis" size={18} color={MUTED} />
    </TouchableOpacity>
  );
  if (message === null) {
    return (
      <Pressable testID="saved-message" onLongPress={openMenu} delayLongPress={300}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
        <Text style={{ color: MUTED, fontSize: 13, flex: 1 }}>{t('savedFolders.gone', { defaultValue: 'This message is no longer available' })} · {sentAt}</Text>
        {actions}
      </Pressable>
    );
  }
  return (
    <Pressable testID="saved-message" onLongPress={openMenu} delayLongPress={300}
      style={{ flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'flex-end', gap: 8, paddingVertical: 6 }}>
      {!mine && (
        <Avatar uri={sender?.avatarImageUrl ? getAvatarUrl(sender.avatarImageUrl, 32) : undefined} size={32} name={name || '?'} />
      )}
      <View style={{ flexShrink: 1, maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4, paddingHorizontal: 4, maxWidth: '100%' }}>
          <Text style={{ color: INK, fontSize: 14, fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>{name}</Text>
          <Text style={{ color: MUTED, fontSize: 12 }}>{sentAt}</Text>
          {pinned && <Icon name="Pin" size={12} color={MUTED} />}
        </View>
        <View testID="saved-bubble" style={{
          maxWidth: '100%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
          ...(mine
            ? { borderBottomRightRadius: 4, backgroundColor: 'rgba(255,255,255,0.11)' }
            : { borderBottomLeftRadius: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' }),
        }}>
          {message ? <LineBody message={message} onLongPress={openMenu} /> : <View style={{ width: 96, height: 16, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.1)' }} />}
        </View>
      </View>
      {actions}
    </Pressable>
  );
}
