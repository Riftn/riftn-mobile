import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../context/ThemeContext';
import { getStoryArchive, momentStill, type StoryItem } from '../../services/stories.service';
import { deleteHighlight, HIGHLIGHT_NAME_MAX, HIGHLIGHT_STORIES_MAX, saveHighlight, type StoryHighlight } from '../../services/story-highlights.service';
import { toastError } from '../../libs/toast';
import { KitButton } from '../page/PageKit';
import { SheetScrollView } from '../ui/DraggableSheet';
import GlassModal from '../ui/GlassModal';

const GAP = 8;
const WHITE = 'hsla(0,0%,100%,1)';

/** Name a highlight and tap the stories that go in it. */
export default function HighlightEditor({ address, highlight, canSeeMature, onClose }: {
  address: string;
  highlight: StoryHighlight | null;
  canSeeMature: boolean;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { isLight } = useAppTheme();
  const [title, setTitle] = useState(highlight?.title ?? '');
  const [picked, setPicked] = useState<string[]>(highlight?.storyIds ?? []);
  const archive = useInfiniteQuery({
    queryKey: ['moment-archive', address, canSeeMature, 'highlights'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getStoryArchive(pageParam),
    getNextPageParam: page => page.next ?? undefined,
    gcTime: 0,
    retry: false,
  });
  const items = archive.data?.pages.flatMap(page => page.items).filter(item => item.status === 'ready' && (!item.isMature || canSeeMature)) ?? [];

  const done = () => {
    void queryClient.invalidateQueries({ queryKey: ['story-highlights', address] });
    onClose();
  };
  const failed = () => toastError(t('stories.highlightSaveFailed', { defaultValue: "Couldn't save it. Try again." }));
  const save = useMutation({ mutationFn: () => saveHighlight(highlight?.id ?? null, { title: title.trim(), storyIds: picked }), onSuccess: done, onError: failed });
  const remove = useMutation({ mutationFn: () => deleteHighlight(highlight!.id), onSuccess: done, onError: failed });
  const askRemove = () => Alert.alert(t('stories.highlightDeleteAsk', { defaultValue: 'Delete this highlight?' }), undefined, [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: () => remove.mutate() },
  ]);
  const busy = save.isPending || remove.isPending;
  const toggle = (id: string) => setPicked(all => all.includes(id) ? all.filter(one => one !== id) : all.length < HIGHLIGHT_STORIES_MAX ? [...all, id] : all);
  const columns = width >= 700 ? 5 : 3;
  const tile = Math.floor((width - 32 - GAP * (columns - 1)) / columns);
  const lang = i18n.language?.replace('_', '-');
  const nameLabel = t('stories.highlightName', { defaultValue: 'Name' });

  return (
    <GlassModal visible onClose={() => { if (!busy) onClose(); }} presentation="bottom" maxHeight="88%">
      <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>
          {highlight ? t('stories.highlightEdit', { defaultValue: 'Edit highlight' }) : t('stories.highlightNewTitle', { defaultValue: 'New highlight' })}
        </Text>
        <TextInput value={title} onChangeText={setTitle} maxLength={HIGHLIGHT_NAME_MAX} placeholder={nameLabel} accessibilityLabel={nameLabel}
          placeholderTextColor="#8B8D90" returnKeyType="done"
          style={{ color: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', backgroundColor: 'rgba(255,255,255,0.05)', height: 44, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 }} />
      </View>
      <SheetScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
          {items.map(item => (
            <Tile key={item.id} item={item} width={tile} on={picked.includes(item.id)} onPress={() => toggle(item.id)}
              date={new Date(item.createdAt).toLocaleDateString(lang, { day: 'numeric', month: 'short' })} />
          ))}
          {archive.isLoading && Array.from({ length: 6 }, (_, i) => (
            <View key={i} style={{ backgroundColor: 'rgba(255,255,255,0.1)', width: tile, height: tile * 1.5, borderRadius: 12 }} />
          ))}
        </View>
        {(archive.isError || archive.hasNextPage) && (
          <View style={{ marginTop: 12, alignItems: 'center' }}>
            <KitButton variant="quiet" disabled={archive.isFetching} label={t(archive.isError ? 'common.retry' : 'common.loadMore')}
              onPress={() => void (archive.hasNextPage ? archive.fetchNextPage() : archive.refetch())} />
          </View>
        )}
      </SheetScrollView>
      <Foot>
        {highlight && (
          <Pressable accessibilityRole="button" disabled={busy} onPress={askRemove}
            style={{ height: 44, paddingHorizontal: 12, justifyContent: 'center', opacity: busy ? 0.45 : 1 }}>
            <Text style={{ color: isLight ? 'hsla(0,74%,38%,1)' : 'hsla(0,91%,71%,1)', fontSize: 14, fontWeight: '600' }}>{t('common.delete', { defaultValue: 'Delete' })}</Text>
          </Pressable>
        )}
        <View style={{ flex: 1 }}>
          <KitButton disabled={busy || !title.trim() || !picked.length} onPress={() => save.mutate()}
            icon={save.isPending ? <ActivityIndicator size="small" color="#A1A1AA" /> : undefined}
            label={highlight || !picked.length
              ? t('common.save', { defaultValue: 'Save' })
              : t('stories.highlightAdd', { count: picked.length, defaultValue_one: 'Highlight {{count}} story', defaultValue_other: 'Highlight {{count}} stories' })} />
        </View>
      </Foot>
    </GlassModal>
  );
}

function Foot({ children }: { children: React.ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: bottom ? 4 : 16 }}>
      {children}
    </View>
  );
}

function Tile({ item, width, on, date, onPress }: { item: StoryItem; width: number; on: boolean; date: string; onPress: () => void }) {
  const { t } = useTranslation();
  const still = momentStill(item);
  // A story keeps the audience it was shared with: mark the ones not everyone will see.
  const close = item.audience === 'close_friends';
  const limited = item.audience !== 'everyone';
  const audience = close ? t('stories.closeFriends', { defaultValue: 'Close friends' }) : t('stories.highlightLimited', { defaultValue: 'Not for everyone' });
  const shade = 'hsla(0,0%,0%,0.55)';
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={limited ? `${date}, ${audience}` : date} onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View style={{ width, height: width * 1.5, borderRadius: 12, overflow: 'hidden', backgroundColor: 'hsla(240,5%,10%,1)' }}>
        {still
          ? <Image source={{ uri: still }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: on ? 1 : 0.8 }} contentFit="cover" />
          : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="film-outline" size={22} color="hsla(0,0%,100%,0.7)" /></View>}
        <View style={{ position: 'absolute', left: 6, bottom: 6, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: shade }}>
          <Text style={{ color: WHITE, fontSize: 11, fontWeight: '600' }}>{date}</Text>
        </View>
        {limited && (
          <View style={{ position: 'absolute', right: 6, bottom: 6, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: shade }}>
            <Ionicons name={close ? 'star-outline' : 'people-outline'} size={12} color={WHITE} />
          </View>
        )}
        <View style={{ position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: WHITE, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? WHITE : 'hsla(0,0%,0%,0.3)' }}>
          {on && <Ionicons name="checkmark" size={14} color="hsla(0,0%,0%,1)" />}
        </View>
      </View>
    </Pressable>
  );
}
