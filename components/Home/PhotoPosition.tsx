import React, { useCallback, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { galleryIndex, subscribeGallery } from '../../libs/media-presentation';

const maxDots = 7;

export default function PhotoPosition({ galleryKey, total, isLight }: {
  galleryKey: string;
  total: number;
  isLight: boolean;
}) {
  const { t } = useTranslation();
  const subscribe = useCallback((notify: () => void) => subscribeGallery(galleryKey, notify), [galleryKey]);
  const index = useSyncExternalStore(subscribe, () => galleryIndex(galleryKey));
  const current = Math.min(index, total - 1);
  const count = Math.min(total, maxDots);
  const start = Math.max(0, Math.min(current - Math.floor(count / 2), total - count));

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={t('upload.photoN', { defaultValue: 'Photo {{n}} of {{total}}', n: current + 1, total })}
      style={{ height: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}
    >
      {Array.from({ length: count }, (_, slot) => {
        const active = start + slot === current;
        const more = (slot === 0 && start > 0) || (slot === count - 1 && start + count < total);
        const size = active ? 6 : more ? 3 : 4;
        return (
          <View key={slot} accessible={false} style={{
            width: size, height: size, borderRadius: size / 2,
            backgroundColor: isLight ? 'hsla(240,6%,10%,1)' : 'hsla(0,0%,100%,1)',
            opacity: active ? 0.9 : 0.45,
          }} />
        );
      })}
    </View>
  );
}
