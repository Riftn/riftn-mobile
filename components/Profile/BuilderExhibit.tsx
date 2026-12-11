import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { ScreenNames } from '../../navigation/ScreenNames';
import { BuilderPin } from '../FeatureRequests/BuilderPin';
import { useTopBuilders, type useMuseumBuilder } from '../../hooks/useTopBuilders';

export function BuilderExhibit({ entry, onClose }: { entry: NonNullable<ReturnType<typeof useMuseumBuilder>>; onClose: () => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [open, setOpen] = useState(false);
  const leaders = useTopBuilders('all', open);
  const { builder, rank } = entry;
  return <View className="rounded-2xl border border-white/10 p-4">
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ alignItems: 'center', gap: 4 }}>
      <BuilderPin rank={rank} size={84} />
      <Text className="text-white font-semibold">{t('badgeMuseum.builder', 'Builder #{{rank}}', { rank })}</Text>
      <Text className="text-white/60">{t('features.topBuilders.allTime', 'All time')}</Text>
    </TouchableOpacity>
    {open && <View style={{ gap: 8, paddingTop: 12 }}>
      <Text className="text-white/70">{t('features.topBuilders.breakdown', '{{shipped}} shipped ({{sp}}) · {{votes}} upvotes ({{vp}}) · {{comments}} comments ({{cp}})', { ...builder, sp: builder.shippedPoints, vp: builder.votePoints, cp: builder.commentPoints })}</Text>
      <Text className="text-white font-semibold">{t('badgeMuseum.allTimeLeaders', 'Top builders · All time')}</Text>
      {leaders.builders.slice(0, 3).map((b, i) => <Text key={b.wallet} className="text-white/80">{i + 1}. {b.username ?? b.wallet} · {t('features.topBuilders.pts', '{{n}} pts', { n: b.points })}</Text>)}
      <TouchableOpacity accessibilityRole="button" onPress={() => { onClose(); navigation.navigate(ScreenNames.FeatureRequests, { tab: 'shipped' }); }}><Text className="text-white font-semibold">{t('badgeMuseum.viewBuild', 'View on Build')}</Text></TouchableOpacity>
    </View>}
  </View>;
}
