import React, { useMemo, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import SmartImage from '../common/SmartImage';
import PageContentSkeleton from '../common/PageContentSkeleton';
import { KitButton, PageEmpty, PageTabs } from '../page/PageKit';
import { useUser } from '../../context/AuthContext';
import { useOpenSignIn } from '../../hooks/useOpenSignIn';
import { useSearchFieldMaterial } from '../../hooks/useSearchFieldMaterial';
import { KeepDarkScope } from '../../libs/jsx/tone';
import { toastError, toastSuccess } from '../../libs/toast';
import { characterCover, deleteCharacter, listCharacters, type UserCharacter } from '../../services/characters.service';
import { CharacterFormSheet } from './CharacterFormSheet';

const GAP = 10;
const PAD = 16;
const mediaButton = { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' } as const;

/** The Creator page's Characters: save people, mascots or styles, then use them in a picture or a video. */
export function CharactersTab({ onUse }: { onUse: (character: UserCharacter) => void }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const half = Math.floor((width - PAD * 2 - GAP) / 2);
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address || '').toLowerCase() || null;
  const searchField = useSearchFieldMaterial();
  const queryClient = useQueryClient();
  const openSignIn = useOpenSignIn();
  const [filter, setFilter] = useState<'mine' | 'public'>('mine');
  const [search, setSearch] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<UserCharacter | null>(null);
  const query = useQuery({ queryKey: ['user-characters', wallet], queryFn: () => listCharacters(wallet), staleTime: 30_000 });
  const remove = useMutation({
    mutationFn: (id: string) => deleteCharacter(wallet!, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['user-characters'] });
      toastSuccess(t('copy.05ac5243905f', { defaultValue: 'Character deleted' }));
    },
    onError: () => toastError(t('copy.f625b14e1b2c', { defaultValue: 'Failed to delete' })),
  });

  const inFilter = useMemo(() => (query.data ?? []).filter(item => filter === 'mine'
    ? !!wallet && item.creator_wallet_address.toLowerCase() === wallet
    : item.visibility === 'public'), [query.data, filter, wallet]);
  const needle = search.trim().toLowerCase();
  const shown = needle ? inFilter.filter(item => `${item.name} ${item.slug} ${item.description}`.toLowerCase().includes(needle)) : inFilter;

  const openForm = (character: UserCharacter | null) => {
    if (!wallet) { openSignIn(); return; }
    setEditing(character);
    setSheetOpen(true);
  };
  const confirmDelete = (character: UserCharacter) => Alert.alert(
    t('copy.1c00ceb37991', { defaultValue: 'Delete character "{{value1}}"?', value1: character.name }), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => remove.mutate(character.id) },
    ]);
  const newLabel = t('copy.4708d98a07eb', { defaultValue: 'New character' });

  const card = (character: UserCharacter) => {
    const cover = characterCover(character);
    const own = !!wallet && character.creator_wallet_address.toLowerCase() === wallet;
    return (
      <View key={character.id} style={{ width: half }}>
        <View className="overflow-hidden bg-theme-neutrals-800" style={{ width: half, height: Math.round(half * 4 / 3), borderRadius: 12 }}>
          {cover ? <SmartImage source={{ uri: cover }} recyclingKey={cover} contentFit="cover" style={{ width: half, height: Math.round(half * 4 / 3) }} /> : null}
          {own && <KeepDarkScope>
            <View style={{ position: 'absolute', top: 8, right: 8, flexDirection: 'row', gap: 8 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${t('common.edit')} ${character.name}`} hitSlop={4} onPress={() => openForm(character)}>
                <View style={mediaButton}><Icon name="Pencil" size={16} color="#FFFFFF" /></View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`${t('common.delete')} ${character.name}`} hitSlop={4} onPress={() => confirmDelete(character)}>
                <View style={mediaButton}><Icon name="Trash2" size={16} color="#FFFFFF" /></View>
              </Pressable>
            </View>
          </KeepDarkScope>}
        </View>
        <Text className="mt-2 text-[14px] font-semibold text-theme-neutrals-100" numberOfLines={1}>{character.name}</Text>
        {!!character.description && <Text className="mt-0.5 text-[13px] leading-[18px] text-theme-neutrals-400" numberOfLines={2}>{character.description}</Text>}
        <KitButton style={{ marginTop: 8 }} variant="quiet" label={t('creator.use')} onPress={() => onUse(character)} />
      </View>
    );
  };

  return (
    <View className="pb-6 pt-3">
      <View className="px-4">
        <Text accessibilityRole="header" className="text-[18px] font-bold text-theme-neutrals-100">{t('creator.toolCharacters')}</Text>
        <Text className="mt-1 text-[13px] leading-[18px] text-theme-neutrals-400">{t('creator.toolCharactersDesc')}</Text>
        <KitButton style={{ marginTop: 12 }} label={newLabel} onPress={() => openForm(null)} />
      </View>
      <PageTabs value={filter} onChange={setFilter} style={{ paddingHorizontal: PAD, paddingTop: 12 }} tabs={[
        { id: 'mine', label: t('copy.5688d8c6e5d9', { defaultValue: 'My characters' }) },
        { id: 'public', label: t('copy.591935b15b1c', { defaultValue: 'Public' }) },
      ]} />
      {(inFilter.length > 4 || !!needle) && (
        <TextInput value={search} onChangeText={setSearch} onFocus={searchField.onFocus} onBlur={searchField.onBlur}
          placeholder={t('copy.ca569b663bd7', { defaultValue: 'Search characters…' })} accessibilityLabel={t('copy.ca569b663bd7', { defaultValue: 'Search characters…' })}
          placeholderTextColor="#a1a1aa" style={[{ borderRadius: 10 }, searchField.surface]} className="mx-4 mt-1 min-h-11 px-4 text-theme-neutrals-100" />
      )}
      {query.isLoading ? <PageContentSkeleton /> : query.isError ? (
        <PageEmpty icon="profile" title={t('moderationPage.loadFailed')} action={<KitButton variant="quiet" label={t('common.retry')} onPress={() => void query.refetch()} />} />
      ) : shown.length ? (
        <View className="flex-row flex-wrap px-4 pt-3" style={{ columnGap: GAP, rowGap: 20 }}>{shown.map(card)}</View>
      ) : (
        <PageEmpty icon={needle ? 'search' : 'profile'}
          title={needle ? t('copy.5ce6ec90ac07', { defaultValue: 'No characters match your search' })
            : filter === 'mine' ? t('copy.cc52c8c41b88', { defaultValue: 'No characters yet' }) : t('copy.4572ea7d20e3', { defaultValue: 'No public characters yet' })}
          body={needle ? t('copy.aae7b50a919a', { defaultValue: 'Try a different name or description.' })
            : filter === 'mine' ? t('copy.d9a8544a6162', { defaultValue: 'Create a character to get started.' }) : undefined} />
      )}
      {wallet && <CharacterFormSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} editing={editing} wallet={wallet} username={user?.username ?? null} />}
    </View>
  );
}
