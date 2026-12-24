import React, { memo, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import { ScreenNames } from '../../navigation/ScreenNames';
import { truncate } from '../../libs/strings.util';
import { LIVEPEER_RTMP_SERVER } from '../../config/constants';
import { encoderCredentials } from '../../libs/live-ingest';
import { Copy } from "../ui/cut-icons";
import Wifi from 'lucide-react-native/dist/esm/icons/wifi';
import { useUser } from '../../context/AuthContext';
import { copyToClipboard, copySecretToClipboard } from '../../libs/clipboard.utils';
import { encoderKeyService, type EncoderCredentials } from '../../services/encoder-key.service';
import SlowKeyframeNotice from './SlowKeyframeNotice';

interface ExternalStreamingOverlayProps {
  encoderKey: string | null;
  serverUrl: string | null;
  permanent: boolean;
  streamKeyLoading: boolean;
  onExitExternal: () => void;
  isLive?: boolean;
  /** The live this screen belongs to; lets it warn about slow encoder keyframes. */
  streamId?: string | null;
  /** While live: folds the card back so the stream shows. */
  onHide?: () => void;
}

export function useProducerCredentials(
  enabled: boolean,
  provider: string | null | undefined,
  ingestUrl: string | null | undefined,
  streamKeyValue: string | null | undefined,
) {
  /**
   * The creator's PERMANENT credentials.
   *
   * The pair below used to be minted with the post, so a creator had to re-key
   * their encoder before every session — which on a console means typing a
   * long string with a controller. These never change, so they are what is
   * shown wherever the creator has them, and pasting them reaches this same
   * broadcast: the ingest resolves the permanent path to whichever stream is
   * waiting, which is the one this screen belongs to.
   *
   * Only on the self-hosted ingest. A Livepeer stream mints its own key and
   * has no permanent path, so it keeps the per-stream pair.
   */
  const user = useUser();
  const wallet = user?.walletAddress || user?.address;
  const focused = useIsFocused();
  const [pair, setPair] = useState<{ owner: string; credentials: EncoderCredentials | null } | null>(null);
  const usePermanent = enabled && focused && !!wallet && provider === 'mediamtx';
  const permanent = usePermanent && pair?.owner === wallet ? pair?.credentials : null;

  useEffect(() => {
    setPair(null);
    if (!usePermanent || !wallet) return;
    let alive = true;
    void encoderKeyService.get().then(credentials => {
      if (alive) setPair({ owner: wallet, credentials: credentials?.server && credentials.streamKey ? credentials : null });
    }).catch(() => { if (alive) setPair({ owner: wallet, credentials: null }); });
    return () => { alive = false; };
  }, [usePermanent, wallet]);

  // OBS joins Server and Stream Key with a slash, so the credentials in a
  // self-hosted URL's query string have to be on the KEY side of that join —
  // otherwise the stream key lands inside the password and the gate refuses it.
  const rawServer =
    ingestUrl || (provider === 'mediamtx' ? null : LIVEPEER_RTMP_SERVER);
  const perStream = encoderCredentials(rawServer, streamKeyValue);
  const serverUrl = permanent ? permanent.server : perStream.server;
  const encoderKey = permanent ? permanent.streamKey : perStream.key;

  if (!enabled || !focused || (usePermanent && pair?.owner !== wallet)) {
    return { serverUrl: null, encoderKey: null, permanent: false };
  }
  return { serverUrl, encoderKey, permanent: !!permanent };
}

const COPY_HIT_SLOP = { top: 12, bottom: 12 } as const;

const ExternalStreamingOverlay: React.FC<ExternalStreamingOverlayProps> = ({
  encoderKey,
  streamKeyLoading,
  onExitExternal,
  isLive = false,
  serverUrl,
  permanent,
  streamId,
  onHide,
}) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();

  const onCopy = (value: string) => () => copyToClipboard(value);
  const placeholder = streamKeyLoading ? t('common.loading', 'Loading…') : '—';

  return (
    <View className="px-6 w-full items-center">
      {isLive ? (
        <View className="flex-row items-center gap-2 mb-3">
          <View className="w-2.5 h-2.5 rounded-full bg-white" />
          <Text className="text-white font-bold text-sm tracking-wider">
            {t('goLive.externalLiveTitle', 'STREAMING FROM EXTERNAL DEVICE')}
          </Text>
        </View>
      ) : (
        <View className="flex-row items-center gap-2 mb-3">
          <Wifi color="#A6A9AC" size={16} />
          <Text className="text-white/80 font-semibold text-sm">
            {t('goLive.externalTitle', 'External Streaming Mode')}
          </Text>
        </View>
      )}

      <Text className="text-white/60 text-center text-[11px] leading-5 mb-4">
        {isLive
          ? t(
              'goLive.externalLiveHint',
              'Your stream is live via external software. The in-app camera is disabled.',
            )
          : t(
              'goLive.externalHint',
              'Connect your streaming software using the details below, then start broadcasting.',
            )}
      </Text>

      {isLive ? <SlowKeyframeNotice streamId={streamId} /> : null}

      <View className="w-full max-w-xs">
        <View className="flex-row items-center mb-3 bg-white/5 rounded-xl px-3 py-2">
          <Text className="text-white/50 text-[11px] mr-2 w-20">
            {t('goLive.streamKey', 'Stream Key')}
          </Text>
          <TouchableOpacity
            onPress={encoderKey && serverUrl ? () => { void copySecretToClipboard(encoderKey).catch(() => {}); } : undefined}
            className="flex-1 flex-row items-center"
            // One line of 11pt text is a thin target; reach to the row's edges.
            hitSlop={COPY_HIT_SLOP}
            disabled={!encoderKey || !serverUrl}
          >
            <Text className="text-white/80 text-[11px] flex-1" numberOfLines={1}>
              {encoderKey ? '••••••••••••' : placeholder}
            </Text>
            {encoderKey && <Copy size={13} color="#A6A9AC" />}
          </TouchableOpacity>
        </View>
        <View className="flex-row items-center bg-white/5 rounded-xl px-3 py-2">
          <Text className="text-white/50 text-[11px] mr-2 w-20">
            {t('goLive.ingestUrl', 'Server URL')}
          </Text>
          <TouchableOpacity
            onPress={serverUrl ? onCopy(serverUrl) : undefined}
            className="flex-1 flex-row items-center"
            hitSlop={COPY_HIT_SLOP}
            disabled={!serverUrl || !encoderKey}
          >
            <Text className="text-white/80 text-[11px] flex-1" numberOfLines={1}>
              {serverUrl ? truncate(serverUrl, 30) : placeholder}
            </Text>
            {serverUrl ? <Copy size={13} color="#A6A9AC" /> : null}
          </TouchableOpacity>
        </View>
      </View>

      {permanent ? (
        <Text className="text-white/40 text-center text-[10px] leading-4 mt-3 max-w-xs">
          {t(
            'goLive.encoderPermanentHint',
            'This key never changes. Set your encoder up once — next time just press Start there and Riftn creates the post for you.',
          )}
        </Text>
      ) : null}

      {/* An encoder left on "auto" sends a keyframe every 8 seconds or so, and
          a viewer cannot start watching until the next one arrives. */}
      <Text className="text-white/40 text-center text-[10px] leading-4 mt-2 max-w-xs">
        {t(
          'goLive.encoderSettingsTip',
          'So your stream opens fast for viewers, set Keyframe Interval to 2 seconds in your encoder (OBS: Settings → Output), and B-frames to 0 if it has that setting. Left on auto, viewers can wait up to 8 seconds for the picture.',
        )}
      </Text>

      {/* Alerts and widgets live beside the key: the OBS overlay link is set up there. */}
      <TouchableOpacity
        onPress={() => navigation.navigate(ScreenNames.LiveStudio)}
        className="mt-4 w-full max-w-xs flex-row items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2"
        activeOpacity={0.85}
      >
        <View className="flex-1">
          <Text className="text-white text-xs font-medium">{t('liveStudio.settingsLinkTitle')}</Text>
          <Text className="text-white/50 text-[11px]" numberOfLines={2}>
            {t('liveStudio.settingsLinkBody')}
          </Text>
        </View>
        <Text className="text-white text-xs font-semibold">{t('liveStudio.open')}</Text>
      </TouchableOpacity>

      {isLive && onHide ? (
        <TouchableOpacity
          onPress={onHide}
          className="mt-5 self-center px-5 h-10 rounded-xl bg-white/10 items-center justify-center"
          activeOpacity={0.85}
        >
          <Text className="text-white/80 text-xs font-semibold">
            {t('goLive.backToStream', 'Back to my stream')}
          </Text>
        </TouchableOpacity>
      ) : null}

      {!isLive && (
        <TouchableOpacity
          onPress={onExitExternal}
          className="mt-5 self-center px-5 h-10 rounded-xl bg-white/10 items-center justify-center"
          activeOpacity={0.85}
        >
          <Text className="text-white/80 text-xs font-semibold">
            {t('goLive.useInAppCamera', 'Use In-App Camera Instead')}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

export default memo(ExternalStreamingOverlay);
