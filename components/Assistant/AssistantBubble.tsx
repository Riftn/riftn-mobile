import { DIGITAL_PURCHASES_ENABLED } from '../../config/storefront';
import SwapActionCard from '../SwapActionCard';
import AssistantActionCard from './AssistantActionCard';
import { assistantActionIds, withoutAssistantActionLinks } from '../../libs/assistantActionLinks';
import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import {
  View,
  Text,
  Image,
  Pressable,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import SmartImage from "../common/SmartImage";
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { VideoView, useVideoPlayer } from 'expo-video';
import { shareAudioWhenSilent } from '../../libs/videoAudioMixing';
import { FEED_BUFFER_OPTIONS } from "../../libs/videoBuffering";
import GlassIndicator from '../ui/GlassIndicator';
import MarkdownText from '../ui/MarkdownText';
import Icon from '../ui/Icon';
import GeneratedAudioPlayer from './GeneratedAudioPlayer';
import { openInApp } from '../../libs/links.utils';
import { AiToolProcessingSkeleton } from './GenerationSkeleton';
import { Painting, type PaintingProps } from './PaintingStage';
import { MODEL3D_MODELS } from '../../config/model3d-models.constants';
import type { AIChatMessage } from '../../services/ai.service';
import { useTranslation } from 'react-i18next';
import { avatarRadius } from "../../libs/avatar-shape";
import { MOTION } from '../../theme/motion';

const AI_AVATAR = require('../../assets/web-icons/ai-assistant-avatar.png');
// One object for every bubble: MarkdownText is memoised, and a fresh style
// each render made it parse the whole reply again for nothing.
const MARKDOWN_STYLE = { fontSize: 14 };
// Screen width minus padding + avatar gutter. Read per render so it follows
// split-screen and fold changes. In the Creator what is made gets the whole
// width, as wide as the box it is asked for in.
const useMediaWidth = (wide?: boolean) => useWindowDimensions().width - 32 - (wide ? 0 : 36);

const MD_IMAGE_RE = /!\[[^\]]*\]\((https?:\/\/[^)]+)\)/g;
const BARE_IMAGE_RE =
  /(?<!\()(https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg)(?:\?\S*)?)(?!\))/gi;

function extractImages(text: string): string[] {
  const urls = new Set<string>();
  for (const m of text.matchAll(MD_IMAGE_RE)) urls.add(m[1]);
  for (const m of text.matchAll(BARE_IMAGE_RE)) urls.add(m[0]);
  return [...urls];
}

function stripImageMarkdown(text: string): string {
  return text
    .replace(MD_IMAGE_RE, '')
    .replace(BARE_IMAGE_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface MediaAction { icon: string; label: string; onPress: () => void; busy?: boolean; disabled?: boolean }

interface AssistantBubbleProps {
  message: AIChatMessage;
  /** The Creator: what is made takes the whole width. */
  wide?: boolean;
  onImagePress?: (url: string, allUrls: string[]) => void;
  /** Attach a generated image back into the composer to edit it. */
  onAttachImage?: (url: string) => void;
  onCopyImage?: (url: string) => void;
  onSaveMedia?: (url: string, kind: 'image' | 'video') => void;
  onPostSong?: (url: string, tokenId: number) => void;
  onPostMedia?: (url: string, kind: 'image' | 'video') => void;
  onEditMedia?: (url: string, kind: 'image' | 'video' | 'audio') => void;
  editingMediaUrl?: string | null;
  /** Generated audio goes out through the OS share sheet, not the camera roll. */
  onShareAudio?: (url: string) => void;
  /** Re-send the last user turn after an error. */
  onRetry?: () => void;
}

/** The floating action row web overlays on generated media. */
const MediaActions: React.FC<{
  actions: MediaAction[];
  /** Top-right for a video: the native controller owns the bottom-right corner. */
  placement?: 'bottom' | 'top';
}> = ({ actions, placement = 'bottom' }) => (
  <View style={[s.mediaActions, placement === 'top' && s.mediaActionsTop]}>
    {actions.map((action) => (
      <TouchableOpacity
        key={action.label}
        onPress={action.onPress}
        disabled={action.disabled || action.busy}
        style={s.mediaActionBtn}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={action.label}
      >
        {action.busy ? <ActivityIndicator size="small" color="#F9FBFF" /> : <Icon name={action.icon as any} size={16} color="#F9FBFF" />}
      </TouchableOpacity>
    ))}
  </View>
);

type Made = Pick<PaintingProps, 'start' | 'turnId'> & { width: number };

/** What can be done with it comes once the dots have gone. */
function useArrival(url: string | undefined) {
  const [arriving] = useState(!url);
  const [there, setThere] = useState(!arriving);
  const onOver = useCallback(() => setThere(true), []);
  return { there, onOver, entering: arriving ? FadeIn.duration(MOTION.quick) : undefined };
}

const GeneratedFilm: React.FC<{ url: string; width: number; height: number; onShows: () => void; pauser: React.MutableRefObject<(() => void) | null> }> = ({ url, width, height, onShows, pauser }) => {
  // Muted + looping autoplay, as web's <video> does. Sound would be a surprise
  // in a chat thread; the controls unmute it.
  const player = useVideoPlayer(url, (p) => {
    shareAudioWhenSilent(p);
    p.loop = true;
    p.muted = true;
    p.bufferOptions = FEED_BUFFER_OPTIONS;
    p.play();
  });
  useEffect(() => {
    pauser.current = () => player.pause();
    return () => { pauser.current = null; };
  }, [player, pauser]);
  return (
    <VideoView
      player={player}
      style={{ width, height }}
      contentFit="cover"
      nativeControls
      fullscreenOptions={{ enable: true }}
      onFirstFrameRender={onShows}
    />
  );
};

const GeneratedVideo: React.FC<Made & {
  /** Left out while it is being made. */
  url?: string;
  onSave?: () => void;
  onPost?: () => void;
  onEdit?: () => void;
  editing?: boolean;
  editDisabled?: boolean;
}> = ({ url, onSave, onPost, onEdit, editing, editDisabled, width, ...wait }) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const [shows, setShows] = useState(false);
  const pauser = useRef<(() => void) | null>(null);
  const { there, onOver, entering } = useArrival(url);
  const height = (width * 9) / 16;

  const actions = [
    ...(onEdit ? [{ icon: 'Scissors', label: t('creator.editInTimeline'), onPress: () => { pauser.current?.(); onEdit(); }, busy: editing, disabled: editDisabled }] : []),
    ...(onSave ? [{ icon: 'Download', label: _copy("copy.f416afe76d99", { defaultValue: "Save video" }), onPress: onSave }] : []),
    ...(onPost ? [{ icon: 'Plus', label: _copy("copy.da5ef19d8108", { defaultValue: "Post video" }), onPress: onPost }] : []),
  ];

  return (
    <View style={s.mediaWrap}>
      <Painting kind="video" waiting={!url} ready={shows} onOver={onOver} width={width} height={height} {...wait}>
        {!!url && <GeneratedFilm url={url} width={width} height={height} onShows={() => setShows(true)} pauser={pauser} />}
      </Painting>
      {there && actions.length > 0 && (
        <Animated.View pointerEvents="box-none" entering={entering} style={StyleSheet.absoluteFill}>
          <MediaActions actions={actions} placement="top" />
        </Animated.View>
      )}
    </View>
  );
};

/** A picture, from the wait for it to what can be done with it. */
const GeneratedPicture: React.FC<Made & { url?: string; onPress: (url: string) => void; actions: MediaAction[] }> = ({ url, width, onPress, actions, ...wait }) => {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const { there, onOver, entering } = useArrival(url);
  return (
    <View style={s.mediaWrap}>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={t("upload.viewImageFullscreen")} accessible={!!url} disabled={!url} onPress={() => { if (url) onPress(url); }}>
        <Painting kind="image" waiting={!url} picture={url} ready={loaded} onOver={onOver} width={width} height={width} {...wait}>
          {!!url && <SmartImage source={{ uri: url }} recyclingKey={url} style={{ width, height: width }} contentFit="cover" onLoad={() => setLoaded(true)} />}
        </Painting>
      </Pressable>
      {there && (
        <Animated.View pointerEvents="box-none" entering={entering} style={StyleSheet.absoluteFill}>
          <MediaActions actions={actions} />
        </Animated.View>
      )}
    </View>
  );
};

/** A 3D model: its picture, and the way into it. */
const GeneratedModel: React.FC<Made & { url?: string; imageUrl?: string }> = ({ url, imageUrl, width, ...wait }) => {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const [square] = useState(!url);
  return (
    <Pressable accessible={!!url} disabled={!url} accessibilityRole="button" accessibilityLabel={t('creator.studioOpenModel')}
      onPress={() => { if (url) void openInApp(url); }} style={[s.mediaWrap, { width }]}>
      <Painting kind="model3d" waiting={!url} ready={loaded || !imageUrl} width={width} height={square || imageUrl ? width : width * 0.6} {...wait}>
        {imageUrl
          ? <SmartImage source={{ uri: imageUrl }} recyclingKey={imageUrl} style={{ width, height: width }} contentFit="contain" onLoad={() => setLoaded(true)} />
          : !!url && <View style={s.modelMark}><Icon name="Package" size={32} color="#A1A1AA" /></View>}
      </Painting>
      {!!url && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 }}><Icon name="Package" size={16} color="#A1A1AA" /><Text style={{ color: '#F9FBFF', fontSize: 13 }}>{t('creator.studioOpenModel')}</Text></View>}
    </Pressable>
  );
};

const AssistantBubble: React.FC<AssistantBubbleProps> = ({
  message,
  wide,
  onImagePress,
  onAttachImage,
  onCopyImage,
  onSaveMedia,
  onPostSong,
  onPostMedia,
  onEditMedia,
  editingMediaUrl,
  onShareAudio,
  onRetry,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const mediaWidth = useMediaWidth(wide);
  const isUser = message.role === 'user';

  const imageUrls = useMemo(() => {
    if (isUser || message.modelUrl) return [];
    const fromField = message.imageUrl ? [message.imageUrl] : [];
    const fromText = extractImages(message.content || '');
    return [...new Set([...fromField, ...fromText])];
  }, [message.content, message.imageUrl, message.modelUrl, isUser]);

  const displayText = useMemo(() => {
    if (isUser) return message.content;
    // Card links show as confirm cards below, not as text.
    const text = withoutAssistantActionLinks(message.content || '');
    return imageUrls.length === 0 ? text : stripImageMarkdown(text);
  }, [message.content, imageUrls, isUser]);
  const actionIds = useMemo(() => (isUser ? [] : assistantActionIds(message.content)), [message.content, isUser]);

  const handlePress = useCallback(
    (url: string) => {
      onImagePress?.(url, imageUrls);
    },
    [onImagePress, imageUrls],
  );

  /* ── User turn ───────────────────────────────────────────────────────── */
  if (isUser) {
    return (
      <Animated.View entering={FadeInDown.duration(200)} style={[s.bubble, s.userBubble]}>
        <View style={s.userColumn}>
          {!!message.attachedImage && (
            <SmartImage source={{ uri: message.attachedImage }} recyclingKey={message.attachedImage} style={s.attachedPreview} />
          )}
          {!!message.content && (
            <View style={[s.content, s.userContent]}>
              <GlassIndicator borderRadius={16} />
              <Text selectable style={s.text}>{message.content}</Text>
            </View>
          )}
        </View>
      </Animated.View>
    );
  }

  /* ── Assistant turn ──────────────────────────────────────────────────── */

  // What is being made waits in the very views its result will be in.
  const waiting = message.making?.kind ?? (message.isVideoGenerating && !message.videoUrl ? 'video'
    : message.isToolProcessing && message.toolType && MODEL3D_MODELS[message.toolType] ? 'model3d' : null);

  // Async work still running — this replaces the text entirely, as on web.
  if (message.isToolProcessing && !waiting) {
    return (
      <Animated.View entering={FadeInDown.duration(200)} style={[s.bubble, s.aiBubble]}>
        <Image source={AI_AVATAR} style={s.avatar} />
        <View style={s.wideColumn}>
          <AiToolProcessingSkeleton content={message.content} />
        </View>
      </Animated.View>
    );
  }

  const hasMedia = !!waiting || imageUrls.length > 0 || !!message.videoUrl || !!message.audioUrl || !!message.modelUrl;

  const pictured = wide && hasMedia;
  const made = { start: message.making, turnId: message.id, width: mediaWidth };
  const pictures: (string | undefined)[] = waiting === 'image' ? [undefined] : imageUrls;
  const words = (
    <>
      {displayText.length > 0 && (
        <View style={[s.content, s.aiContent]}>
          <MarkdownText content={message.isError ? displayText.replace(/\bDHB\b/g, t('tip.tokensUnit')) : displayText} style={MARKDOWN_STYLE} selectable />
        </View>
      )}

      {displayText.length > 0 && !message.isError && !message.isStreaming && (
        <CopyTextButton text={displayText} label={t('common.copy')} copiedLabel={t('postInfo.copied')} />
      )}
    </>
  );

  return (
    <Animated.View entering={FadeInDown.duration(200)} style={[s.bubble, s.aiBubble]}>
      {!pictured && <Image source={AI_AVATAR} style={s.avatar} />}
      <View style={hasMedia ? s.wideColumn : s.column}>
        {/* A picture lands where its wait was, so its words come after it. */}
        {!waiting && !message.imageUrl && words}

        {(waiting === 'video' || !!message.videoUrl) && (
          <GeneratedVideo
            {...made}
            url={message.videoUrl}
            onSave={onSaveMedia ? () => onSaveMedia(message.videoUrl!, 'video') : undefined}
            onPost={onPostMedia ? () => onPostMedia(message.videoUrl!, 'video') : undefined}
            onEdit={onEditMedia ? () => onEditMedia(message.videoUrl!, 'video') : undefined}
            editing={!!message.videoUrl && editingMediaUrl === message.videoUrl}
            editDisabled={!!editingMediaUrl}
          />
        )}

        {message.audioUrl && (
          <GeneratedAudioPlayer audioUrl={message.audioUrl} onSave={onShareAudio}
            onPost={onPostSong && message.lyricsPostId ? url => onPostSong(url, message.lyricsPostId!) : undefined}
            onEdit={onEditMedia ? url => onEditMedia(url, 'audio') : undefined}
            editing={editingMediaUrl === message.audioUrl} editDisabled={!!editingMediaUrl} />
        )}

        {(waiting === 'model3d' || !!message.modelUrl) && <GeneratedModel {...made} url={message.modelUrl} imageUrl={message.imageUrl} />}

        {pictures.map((url) => (
            <GeneratedPicture
              key={!url || url === message.imageUrl ? 'made' : url}
              {...made}
              url={url}
              onPress={handlePress}
              actions={!url ? [] : [
                ...(onEditMedia ? [{ icon: 'Scissors', label: t('creator.editInTimeline'),
                  onPress: () => onEditMedia(url, 'image'), busy: editingMediaUrl === url, disabled: !!editingMediaUrl }] : []),
                ...(onAttachImage
                  ? [
                      {
                        icon: 'Paperclip',
                        label: _copy("copy.70db13133298", { defaultValue: "Edit this image" }),
                        onPress: () => onAttachImage(url),
                      },
                    ]
                  : []),
                ...(onCopyImage
                  ? [{ icon: 'Copy', label: _copy("copy.3cb27ae0fbca", { defaultValue: "Copy image" }), onPress: () => onCopyImage(url) }]
                  : []),
                ...(onSaveMedia
                  ? [
                      {
                        icon: 'Download',
                        label: _copy("copy.58e909c0f4cc", { defaultValue: "Save image" }),
                        onPress: () => onSaveMedia(url, 'image'),
                      },
                    ]
                  : []),
                ...(onPostMedia
                  ? [
                      {
                        icon: 'Plus',
                        label: _copy("copy.60232c175e02", { defaultValue: "Post image" }),
                        onPress: () => onPostMedia(url, 'image'),
                      },
                    ]
                  : []),
              ]}
            />
        ))}

        {!!message.imageUrl && words}

        {actionIds.map((id) => <AssistantActionCard key={id} actionId={id} />)}

        {/* Swapping tokens is exchange functionality the App Store build leaves out (3.1.5). */}
        {!!message.swapAction && DIGITAL_PURCHASES_ENABLED && <SwapActionCard action={message.swapAction} />}

        {message.isError && onRetry && (
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={s.retry}>
            <Text style={s.retryText}>{t('common.retry')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </Animated.View>
  );
};

/** Copy button under an assistant text reply (Requests 1a783503). */
const CopyTextButton = ({ text, label, copiedLabel }: { text: string; label: string; copiedLabel: string }) => {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const onPress = useCallback(() => {
    void Clipboard.setStringAsync(text);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }, [text]);
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={s.copyBtn} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}>
      <Icon name={copied ? 'Check' : 'Copy'} size={14} color="#A6A9AC" />
      <Text style={s.copyText}>{copied ? copiedLabel : label}</Text>
    </TouchableOpacity>
  );
};

const s = StyleSheet.create({
  bubble: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
  },
  aiBubble: {
    alignSelf: 'stretch',
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: avatarRadius(28),
    marginRight: 8,
    marginTop: 2,
  },
  column: { flexShrink: 1, alignItems: 'flex-start', gap: 8, maxWidth: '86%' },
  wideColumn: { flex: 1, alignItems: 'flex-start', gap: 8 },
  userColumn: { alignItems: 'flex-end', gap: 6 },
  content: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  userContent: {
    borderBottomRightRadius: 4,
  },
  aiContent: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderBottomLeftRadius: 4,
    alignSelf: 'stretch',
  },
  text: {
    color: '#F9FBFF',
    fontSize: 14,
    lineHeight: 20,
  },
  attachedPreview: {
    width: 120,
    height: 120,
    borderRadius: 12,
  },
  mediaWrap: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
    alignSelf: 'stretch',
  },
  modelMark: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mediaActions: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    gap: 8,
  },
  mediaActionsTop: {
    bottom: undefined,
    top: 10,
  },
  mediaActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  retry: { paddingVertical: 4 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 2, marginTop: -2 },
  copyText: { color: '#A6A9AC', fontSize: 12 },
  retryText: {
    color: '#A6A9AC',
    fontSize: 12,
    textDecorationLine: 'underline',
  },
});

export default memo(AssistantBubble);
