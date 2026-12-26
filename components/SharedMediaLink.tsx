import React, { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { BottomTabParamList } from '../navigation/types';
import { ScreenNames } from '../navigation/ScreenNames';
import { useUser } from '../context/AuthContext';
import { useKidsModeLock } from '../hooks/useKidsModeLock';
import { MATURE_CONTENT_ENABLED } from '../config/storefront';
import { getStory } from '../services/stories.service';
import { openStoryViewer } from '../store/stories.store';
import { getStationsByUuid, type RadioStation } from '../libs/radio-browser';
import { toastError } from '../libs/toast';
import RadioStage from './Music/RadioStage';
import { setMomentLinkHandler, type MomentLink } from '../libs/deeplink.events';

export default function SharedMediaLink() {
  const { t } = useTranslation();
  const routeLink = useRoute<RouteProp<BottomTabParamList, typeof ScreenNames.Home>>().params?.sharedMedia;
  // A moment tapped inside the app opens over the page it was tapped on.
  const [tapped, setTapped] = useState<(MomentLink & { kind: 'moment' }) | null>(null);
  useEffect(() => {
    setMomentLinkHandler((next) => setTapped({ ...next, kind: 'moment' }));
    return () => setMomentLinkHandler(null);
  }, []);
  const link = routeLink ?? tapped;
  const navigation = useNavigation<BottomTabNavigationProp<BottomTabParamList>>();
  const [station, setStation] = useState<RadioStation | null>(null);
  const user = useUser();
  const address = (user?.walletAddress || user?.address || '').toLowerCase();
  const kids = useKidsModeLock();
  const mature = MATURE_CONTENT_ENABLED && !!address && user?.showMatureContent === true && !kids;
  useEffect(() => {
    if (!link) return;
    let active = true;
    setStation(null);
    async function resolve() {
      if (!link) return;
      if (link.kind === 'station') {
        const stations = await getStationsByUuid([link.id]);
        const selected = stations.find(s => s.stationuuid === link.id);
        if (!selected) throw new Error('Station unavailable');
        if (active) setStation(selected);
        return;
      }
      const { author, item } = await getStory(link.id, !!address);
      if (!author || !item.shareable || item.expired || item.status !== 'ready' ||
          !(Date.parse(item.expiresAt) > Date.now()) || (item.isMature && !mature)) {
        throw new Error('Moment unavailable');
      }
      if (active) openStoryViewer([{ author, own: author.address.toLowerCase() === address,
        following: false, seen: item.viewed, latestAt: item.createdAt, items: [item] }],
        0, true, { openComments: !!link.reply });
    }
    void resolve().catch(() => {
      if (active) toastError(t(link.kind === 'moment' ? 'stories.originalUnavailable' : 'common.somethingWentWrong'));
    }).finally(() => {
      if (!active) return;
      if (routeLink) navigation.setParams({ sharedMedia: undefined });
      else setTapped(null);
    });
    return () => { active = false; };
  }, [link, routeLink, address, mature, navigation, t]);
  if (!station) return null;
  return (
    <Modal transparent visible onRequestClose={() => setStation(null)}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 18, backgroundColor: '#000b' }}>
        <RadioStage station={station} />
        <Pressable accessibilityRole="button" onPress={() => setStation(null)} style={{ padding: 18 }}>
          <Text style={{ textAlign: 'center', color: 'white' }}>{t('common.close')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}
