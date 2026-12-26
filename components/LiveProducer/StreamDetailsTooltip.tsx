import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, Dimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import GlassModal from '../ui/GlassModal';
import { LiveStreamEntity } from '../../services/live.service';
import { truncate } from '../../libs/strings.util';
import { X } from "../ui/cut-icons";
import { Copy } from "../ui/cut-icons";
import { copyToClipboard, copySecretToClipboard } from '../../libs/clipboard.utils';
import SkeletonBlock from '../Feed/SkeletonBlock';

interface StreamDetailsTooltipProps {
  visible: boolean;
  sourceRect: { x: number; y: number; width: number; height: number } | null;
  streamEntity: LiveStreamEntity | null;
  streamKeyValue: string | null;
  serverUrl: string | null;
  streamKeyLoading: boolean;
  streamKeyError: string | null;
  onClose: () => void;
  onInteract: () => void;
}

const StreamDetailsTooltip: React.FC<StreamDetailsTooltipProps> = ({
  visible,
  sourceRect,
  streamEntity,
  streamKeyValue,
  serverUrl,
  streamKeyLoading,
  streamKeyError,
  onClose,
  onInteract,
}) => {
  const { t: _copy } = _useCopy();
  const { width: screenWidth } = Dimensions.get('window');
  const tooltipWidth = Math.min(screenWidth - 64, 360);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedServer, setCopiedServer] = useState(false);
  const { t } = useTranslation();

  const onCopy = useCallback((type: 'key' | 'server', value: string) => async () => {
    if (type === 'key') {
      try { await copySecretToClipboard(value); } catch { return; }
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1600);
    } else {
      copyToClipboard(value);
      setCopiedServer(true);
      setTimeout(() => setCopiedServer(false), 1600);
    }
    onInteract();
  }, [onInteract]);

  if (!visible || !sourceRect || !streamEntity) return null;

  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      backdropScope="panel"
      wrapPanel={false}
    >
      <View
        style={{
          position: 'absolute',
          left: Math.min(Math.max(12, sourceRect.x), screenWidth - tooltipWidth - 12),
          top: sourceRect.y - 12,
          width: tooltipWidth,
        }}
      >
        <View className="rounded-xl overflow-hidden border border-white/10" onTouchStart={onInteract}>
            {/* Solid, not glass: expo-blur does not blur on Android, so the old
                30% fill let the camera preview read through this copy. */}
            <View className="absolute inset-0 dark-surface bg-zinc-900" />
            <View className="p-4 pb-5">
              <TouchableOpacity
                onPress={onClose}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                className="absolute top-2 right-2 p-1 rounded-lg bg-white/10"
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
              >
                <X size={14} color="#ffffff" />
              </TouchableOpacity>
              <Text className="text-white font-semibold text-sm" numberOfLines={2}>
                {streamEntity.title || ''}
              </Text>
              {streamEntity.description ? (
                <Text className="text-white/70 text-[11px] mt-1.5" style={{ lineHeight: 17 }}>
                  {streamEntity.description}
                </Text>
              ) : null}
              <View className="mt-3">
                <Text className="text-white/50 text-[11px]">
                  {t('live.detailsStatus')} <Text className="text-white/70">{streamEntity.status || t('live.detailsUnknown')}</Text>
                </Text>
                {streamEntity.playbackId && (
                  <Text className="text-white/50 text-[11px] mt-1">
                    {t('live.detailsPlaybackId')} <Text className="text-white/70">{truncate(streamEntity.playbackId, 28)}</Text>
                  </Text>
                )}
                <View className="mt-1">
                  <View className="flex-row items-center">
                    <Text className="text-white/50 text-[11px] mr-1">{t('live.detailsKey')}</Text>
                    {streamKeyLoading ? (
                      <SkeletonBlock style={{ width: 90, height: 9 }} />
                    ) : streamKeyError ? (
                      <Text className="text-white/70 text-[11px]" numberOfLines={1}>{truncate(streamKeyError, 32)}</Text>
                    ) : streamKeyValue && serverUrl ? (
                      <TouchableOpacity
                        onPress={onCopy('key', streamKeyValue)}
                        className="flex-1"
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <Text className="text-white/70 text-[11px]" numberOfLines={1}>
                          {copiedKey ? t('toasts.copied') : '••••••••••••'}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <Text className="text-white/40 text-[11px]">{t('live.detailsUnavailable')}</Text>
                    )}
                    {!copiedKey && !streamKeyLoading && !streamKeyError && serverUrl && streamKeyValue && <Copy size={14} color="white" />}
                  </View>
                </View>
                {streamEntity.livepeerId && (
                  <Text className="text-white/50 text-[11px] mt-1">
                    {t('live.detailsLivepeerId')} <Text className="text-white/70">{truncate(streamEntity.livepeerId, 28)}</Text>
                  </Text>
                )}
                {serverUrl && streamKeyValue && !streamKeyLoading && !streamKeyError && <View className="mt-2 flex-row items-center">
                  <Text className="text-white/50 text-[11px] mr-1">{_copy("copy.8d6f0c73fbaf", { defaultValue: "RTMP:" })}</Text>
                  <TouchableOpacity
                    onPress={onCopy('server', serverUrl)}
                    className="flex-1"
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text className="text-white/70 text-[11px]" numberOfLines={1}>
                      {copiedServer ? t('toasts.copied') : truncate(serverUrl, 40)}
                    </Text>
                  </TouchableOpacity>
                  {!copiedServer && <Copy size={14} color="white" />}
                </View>}
              </View>
            </View>
        </View>
        <View
          style={{
            position: 'absolute',
            bottom: -8,
            left: 28,
            width: 16,
            height: 16,
            transform: [{ rotate: '45deg' }],
          }}
        >
          <View className="absolute inset-0 dark-surface bg-zinc-900 rounded" />
          <View className="absolute inset-0 rounded border border-white/10" />
        </View>
      </View>
    </GlassModal>
  );
};

export default memo(StreamDetailsTooltip);
