import React, { useState } from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import EmptyArt from '../ui/EmptyArt';
import GlassModal from '../ui/GlassModal';
import LoadErrorState from '../ui/LoadErrorState';
import { SheetScrollView } from '../ui/DraggableSheet';
import NameBadge from '../common/NameBadge';
import PageContentSkeleton from '../common/PageContentSkeleton';
import PersonAvatar from '../common/PersonAvatar';
import HidePersonSheet from '../Hide/HidePersonSheet';
import type { HidePerson } from '../Hide/HidePersonPanel';
import { getAvatarUrl } from '../../libs/misc';
import { personName } from '../../libs/person-name';
import { getHiddenPeople, HIDDEN_PEOPLE_KEY, type HiddenPerson } from '../../services/person-view.service';

const NOBODY: HiddenPerson[] = [];

/**
 * Settings > Privacy: everyone you hide something of, or something from, muted
 * people included. Each opens the same sheet as the Hide row in the menus.
 */
export default function MutedAccountsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [person, setPerson] = useState<HidePerson | null>(null);
  const { data: people = NOBODY, isLoading, isLoadingError, refetch } = useQuery({
    queryKey: [HIDDEN_PEOPLE_KEY],
    queryFn: getHiddenPeople,
    enabled: visible,
    refetchOnMount: 'always',
  });

  const renderItem = ({ item }: { item: HiddenPerson }) => {
    const picture = getAvatarUrl(item.avatarImageUrl || '');
    const name = personName(item as any);
    return (
      <View className="px-4 py-3 flex-row items-center">
        <PersonAvatar person={item as any} onLeave={onClose} uri={picture && picture !== 'default-avatar' ? picture : undefined} size={36} className="mr-3" name={name} />
        <View className="flex-1 min-w-0 mr-3">
          <View className="flex-row items-center">
            <Text className="text-white text-sm font-medium shrink" numberOfLines={1}>{name}</Text>
            <NameBadge address={item.address} size={14} />
          </View>
          {item.username ? <Text className="text-theme-neutrals-400 text-xs mt-0.5" numberOfLines={1}>@{item.username}</Text> : null}
        </View>
        <TouchableOpacity
          onPress={() => setPerson({ address: item.address, name })}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`${t('hidePerson.change')} ${name}`}
          className="bg-white/[0.06] border border-white/10 px-3 h-9 justify-center rounded-lg"
        >
          <Text className="text-white/80 text-xs font-semibold">{t('hidePerson.change')}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="75%" blurIntensity={30}>
      <Text className="text-white font-bold text-lg px-4 pt-4 pb-3">{t('hidePerson.list')}</Text>
      <View style={{ height: 400 }}>
        {isLoading ? (
          <PageContentSkeleton section count={4} style={{ paddingVertical: 12 }} />
        ) : isLoadingError ? (
          <LoadErrorState compact onRetry={() => void refetch()} />
        ) : people.length === 0 ? (
          <View className="px-4 py-8 items-center justify-center">
            <EmptyArt icon="accounts" />
            <Text className="text-theme-neutrals-400 text-sm mt-2">{t('hidePerson.nobody')}</Text>
          </View>
        ) : (
          <FlatList
            renderScrollComponent={(props) => <SheetScrollView {...props} />}
            data={people}
            renderItem={renderItem}
            keyExtractor={(item) => item.address}
          />
        )}
      </View>
      <Text className="text-theme-neutrals-400 text-xs px-4 pt-3 pb-6">{t('settings.mutedAlertsLink')}</Text>
      <HidePersonSheet person={person} onClose={() => setPerson(null)} />
    </GlassModal>
  );
}
