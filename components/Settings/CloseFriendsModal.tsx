import React, { useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import GlassModal from '../ui/GlassModal';
import { SheetScrollView } from '../ui/DraggableSheet';
import EmptyArt from '../ui/EmptyArt';
import NameBadge from '../common/NameBadge';
import PageContentSkeleton from '../common/PageContentSkeleton';
import PersonAvatar from '../common/PersonAvatar';
import { useCloseFriends } from '../Stories/useCloseFriends';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { mentionSearch, type MentionUser } from '../../services/mention.service';
import { getAvatarUrl } from '../../libs/misc';
import { personName } from '../../libs/person-name';
import { toastError } from '../../libs';

const MOST = 500;
const NOBODY: MentionUser[] = [];

/**
 * Settings > Privacy > Close friends: the same list a story's audience uses,
 * so it can be kept without starting a story. Typing finds people to add.
 */
export default function CloseFriendsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const { closeFriends, changeCloseFriends } = useCloseFriends(visible, () =>
    toastError(t('common.somethingWentWrong', { defaultValue: 'Something went wrong' })),
  );
  const query = input.trim().replace(/^@/, '');
  const debounced = useDebouncedValue(query, 220);
  const { data: found = NOBODY, isFetching } = useQuery({
    queryKey: ['story-mention-people', debounced],
    queryFn: () => mentionSearch(debounced),
    enabled: visible && query === debounced && debounced.length > 0,
    staleTime: 30_000,
  });
  const friends = closeFriends ?? NOBODY;
  const isFriend = (person: MentionUser) => friends.some((friend) => friend.address.toLowerCase() === person.address.toLowerCase());
  const loading = query ? query !== debounced || isFetching : closeFriends === null;
  const people = query ? found.filter((person) => person.username && /^0x[0-9a-f]{40}$/i.test(person.address)) : friends;

  const close = () => {
    setInput('');
    onClose();
  };

  const renderItem = ({ item }: { item: MentionUser }) => {
    const picture = getAvatarUrl(item.avatarImageUrl || '');
    const name = personName(item);
    const added = isFriend(item);
    return (
      <View className="px-4 py-3 flex-row items-center">
        <PersonAvatar
          person={item}
          onLeave={close}
          uri={picture && picture !== 'default-avatar' ? picture : undefined}
          size={36}
          className="mr-3"
          name={name}
        />
        <View className="flex-1 min-w-0 mr-3">
          <View className="flex-row items-center">
            <Text className="text-white text-sm font-medium shrink" numberOfLines={1}>{name}</Text>
            <NameBadge address={item.address} size={14} />
          </View>
          {item.username ? <Text className="text-theme-neutrals-400 text-xs mt-0.5" numberOfLines={1}>@{item.username}</Text> : null}
        </View>
        <TouchableOpacity
          onPress={() => {
            if (added) changeCloseFriends(friends.filter((friend) => friend.address.toLowerCase() !== item.address.toLowerCase()));
            else changeCloseFriends([...friends, item]);
          }}
          disabled={closeFriends === null || (!added && friends.length >= MOST)}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`${added ? t('common.remove') : t('callList.add')} ${name}`}
          className="bg-white/[0.06] border border-white/10 px-3 h-9 justify-center rounded-lg"
        >
          <Text className="text-white/80 text-xs font-semibold">{added ? t('common.remove') : t('callList.add')}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <GlassModal visible={visible} onClose={close} presentation="bottom" dragFromContent maxHeight="85%" blurIntensity={30}>
      <View className="px-4 pt-4 pb-3">
        <Text className="text-white font-bold text-lg">{t('stories.closeFriends')}</Text>
        <TextInput
          value={input}
          onChangeText={setInput}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('common.search')}
          placeholderTextColor="#8B8D90"
          accessibilityLabel={t('common.search')}
          className="mt-3 bg-white/5 border border-white/10 rounded-[12px] px-4 py-3 text-white text-sm"
        />
      </View>
      <View className="pb-6" style={{ height: 400 }}>
        {loading ? (
          <PageContentSkeleton section count={4} style={{ paddingVertical: 12 }} />
        ) : people.length === 0 ? (
          <View className="px-4 py-8 items-center justify-center">
            <EmptyArt icon="accounts" />
            {query ? <Text className="text-theme-neutrals-400 text-sm mt-2">{t('follow.noResults')}</Text> : null}
          </View>
        ) : (
          <FlatList
            renderScrollComponent={(props) => <SheetScrollView {...props} />}
            keyboardShouldPersistTaps="handled"
            data={people}
            extraData={closeFriends}
            renderItem={renderItem}
            keyExtractor={(person) => person.address}
          />
        )}
      </View>
    </GlassModal>
  );
}
