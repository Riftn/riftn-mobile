import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import CustomSwitch from '../ui/CustomSwitch';
import Icon from '../ui/Icon';
import LoadErrorState from '../ui/LoadErrorState';
import NameBadge from '../common/NameBadge';
import PersonAvatar from '../common/PersonAvatar';
import { useUser } from '../../context/AuthContext';
import { useUserProfileData } from '../../hooks/useUserProfileData';
import { toastError } from '../../libs';
import { getAvatarUrl } from '../../libs/misc';
import { personName } from '../../libs/person-name';
import { getPersonView, setPersonView, type PersonView } from '../../services/person-view.service';

/** `address` may be a handle, where a menu knows no more. */
export type HidePerson = { address: string; name?: string | null };

/** One person and four switches: what you see of them, and what they see of you. */
export default function HidePersonPanel({ person, onChange }: { person: HidePerson; onChange?: (change: Partial<PersonView>) => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const me = useUser();
  const { data: profile } = useUserProfileData(true, person.address);
  const address = (/^0x[0-9a-f]{40}$/i.test(person.address) ? person.address : profile?.address || '').toLowerCase();
  const key = ['person-view', (me?.walletAddress || me?.address || '').toLowerCase(), address];
  const { data: view, isLoadingError, refetch } = useQuery({ queryKey: key, queryFn: () => getPersonView(address), enabled: !!address, refetchOnMount: 'always', retry: 1 });
  const { mutate, isPending } = useMutation({
    mutationFn: (change: Partial<PersonView>) => setPersonView(address, change),
    onMutate: async (change) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<PersonView>(key);
      if (before) client.setQueryData<PersonView>(key, { ...before, ...change });
      return { before };
    },
    onSuccess: (next, change) => {
      client.setQueryData(key, next);
      onChange?.(change);
    },
    onError: (error: any, change, context) => {
      if (context?.before) client.setQueryData(key, context.before);
      toastError(change.myPosts === false && error?.status === 409 ? t('hidePerson.paying') : t('common.tryAgain'));
    },
  });

  const name = profile ? personName(profile) : person.name || '';
  const picture = getAvatarUrl(profile?.avatarImageUrl || '');
  // The whole row flips the switch; a screen reader lands on the switch itself.
  const row = (field: keyof PersonView, label: string) => (
    <TouchableOpacity className="flex-row items-center" style={{ minHeight: 48 }} activeOpacity={0.7} accessible={false} disabled={!view || isPending} onPress={() => mutate({ [field]: !view?.[field] })}>
      <Icon name={field.endsWith('Stories') ? 'CircleDashed' : 'Image'} size={20} color="#F4F4F5" />
      <Text className="flex-1 text-white text-[15px] font-medium ml-3 mr-3">{label}</Text>
      <CustomSwitch value={view?.[field] ?? true} disabled={!view || isPending} onValueChange={(on) => mutate({ [field]: on })} accessibilityLabel={label} />
    </TouchableOpacity>
  );

  return (
    <View testID="hide-person">
      <View className="flex-row items-center">
        <PersonAvatar person={{ address, username: profile?.username }} uri={picture && picture !== 'default-avatar' ? picture : undefined} size={44} className="mr-3" name={name} />
        <View className="flex-1 min-w-0">
          <View className="flex-row items-center">
            <Text className="text-white text-base font-semibold shrink" numberOfLines={1}>{name}</Text>
            <NameBadge address={address} user={profile as any} size={16} />
          </View>
          <Text className="text-theme-neutrals-400 text-sm" style={{ height: 20 }} numberOfLines={1}>{profile?.username ? `@${profile.username}` : ''}</Text>
        </View>
      </View>
      {isLoadingError ? <LoadErrorState compact onRetry={() => void refetch()} /> : (
        <>
          <Text className="text-theme-neutrals-400 text-sm mt-5">{t('hidePerson.youSee')}</Text>
          {row('theirStories', t('hidePerson.theirStories'))}
          {row('theirPosts', t('hidePerson.theirPosts'))}
          <Text className="text-theme-neutrals-400 text-sm mt-4">{t('hidePerson.theySee')}</Text>
          {row('myStories', t('hidePerson.myStories'))}
          {row('myPosts', t('hidePerson.myPosts'))}
        </>
      )}
    </View>
  );
}
