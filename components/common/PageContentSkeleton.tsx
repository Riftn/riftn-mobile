import React from 'react';
import { View, type ViewProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouteBusy } from '../../context/RouteBusyContext';
import SkeletonBlock from '../Feed/SkeletonBlock';

export default function PageContentSkeleton({ style, section = false }: Pick<ViewProps, 'style'> & { section?: boolean }) {
  useRouteBusy(!section);
  const { t } = useTranslation();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('common.loading')}
      // Page-level rows start at the top like the real ones, even inside a centred holder.
      style={[{ width: '100%', maxWidth: 560, paddingHorizontal: 16, gap: 16 }, !section && { marginBottom: 'auto', paddingTop: 16 }, style]}>
      {[0, 1, 2].map(row => (
        <View key={row} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <SkeletonBlock style={{ width: 40, height: 40, borderRadius: 8 }} />
          <View style={{ flex: 1, gap: 7 }}>
            <SkeletonBlock style={{ width: row === 1 ? '52%' : '65%', height: 12 }} />
            <SkeletonBlock style={{ width: '38%', height: 9 }} />
          </View>
        </View>
      ))}
    </View>
  );
}
