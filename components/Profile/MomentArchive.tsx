import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useUser } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useEndAhead, type AskForMore } from '../../hooks/useEndAhead';
import { useKidsModeLock } from '../../hooks/useKidsModeLock';
import { MATURE_CONTENT_ENABLED } from '../../config/storefront';
import { getStory, getStoryArchive, momentStill, setArchiveCover, type StoryItem } from '../../services/stories.service';
import { storiesState, openStoryViewer, closeStoryViewer } from '../../store/stories.store';
import { toastError, toastSuccess } from '../../libs/toast';
import { formatCount } from '../../libs/format-count';
import { KitButton, useKitColors } from '../page/PageKit';

/**
 * Moment archive on your own profile: a round bubble like a Moment ring with a
 * cover you pick (newest moment until you do), and a row of photo tiles of
 * every moment you ever shared. Only you see it.
 */
export default function MomentArchive() {
  const { t } = useTranslation();
  const user = useUser();
  const address = (user?.walletAddress || user?.address || '').toLowerCase();
  const kidsMode = useKidsModeLock();
  const canSeeMature = MATURE_CONTENT_ENABLED && !!user?.showMatureContent && !kidsMode;
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const { isLight } = useAppTheme();
  const kit = useKitColors();
  const queryClient = useQueryClient();
  const coverKey = ['moment-archive-cover', address, canSeeMature];
  const cover = useQuery({
    queryKey: coverKey,
    enabled: !!address,
    queryFn: async () => {
      const page = await getStoryArchive(undefined, 1);
      const usable = (item?: StoryItem | null) => item && item.address.toLowerCase() === address && (!item.isMature || canSeeMature) ? item : null;
      return { hasItems: page.items.length > 0, picked: usable(page.cover), newest: usable(page.items?.[0]) };
    },
    staleTime: 60_000,
    retry: false,
  });
  const pick = useMutation({
    mutationFn: (id: string | null) => setArchiveCover(id),
    onSuccess: ({ cover: picked }: { cover: StoryItem | null }) => {
      queryClient.setQueryData(coverKey, { ...cover.data, picked });
      setPicking(false);
      toastSuccess(t('stories.archiveCoverSaved', { defaultValue: 'Archive cover saved' }));
    },
    onError: () => toastError(t('stories.archiveCoverFailed', { defaultValue: "Couldn't save the cover. Try again." })),
  });
  if (!address || !cover.data?.hasItems) return null;
  const shown = cover.data?.picked ?? cover.data?.newest ?? null;
  const still = momentStill(shown);
  const title = t('stories.momentArchive', { defaultValue: 'Story archive' });
  const privacyLabel = t('stories.archiveOnlyYou', { defaultValue: 'Only you can see this' });
  const ink = isLight ? 'hsla(240,8%,4%,1)' : '#fff';
  const ink2 = isLight ? 'hsla(240,8%,4%,0.72)' : 'hsla(240,5%,72%,1)';
  const ring = isLight ? 'hsla(240,8%,7%,1)' : kit.activeBg;
  return (
    <View className="mt-3">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { setOpen(!open); setPicking(false); }}
          accessibilityLabel={`${title}. ${privacyLabel}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, flexShrink: 1, opacity: pressed ? 0.85 : 1 })}>
          <View style={{ width: 56, height: 56, borderRadius: 28, padding: 2, backgroundColor: ring }}>
            <View style={{ flex: 1, borderRadius: 26, borderWidth: 2, borderColor: isLight ? '#fff' : '#0a0a0d', overflow: 'hidden', backgroundColor: 'hsla(240,5%,16%,1)', alignItems: 'center', justifyContent: 'center' }}>
              {still
                ? <Image source={{ uri: still }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                : <Ionicons name="archive-outline" size={20} color="#fff" />}
            </View>
          </View>
          <View style={{ flexShrink: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text numberOfLines={1} style={{ color: ink, fontSize: 14, fontWeight: '600' }}>{title}</Text>
              <Ionicons name="lock-closed" size={12} color={ink2} />
            </View>
            <Text numberOfLines={1} style={{ color: ink2, fontSize: 12, marginTop: 2 }}>{privacyLabel}</Text>
          </View>
        </Pressable>
        {open && (
          <View style={{ marginLeft: 'auto' }}>
            <KitButton variant="quiet" label={picking ? t('common.cancel', { defaultValue: 'Cancel' }) : t('stories.changeCover', { defaultValue: 'Change cover' })}
              onPress={() => setPicking(!picking)} />
          </View>
        )}
      </View>
      {open && picking && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <Text style={{ color: ink2, fontSize: 12 }}>{t('stories.pickCoverHint', { defaultValue: 'Tap a story to use it as your cover.' })}</Text>
          {cover.data?.picked && (
            <Pressable accessibilityRole="button" disabled={pick.isPending} onPress={() => pick.mutate(null)} hitSlop={10}>
              <Text style={{ color: ink, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' }}>{t('stories.useNewestCover', { defaultValue: 'Use newest' })}</Text>
            </Pressable>
          )}
        </View>
      )}
      {open && (
        <ArchiveItems key={address + canSeeMature} address={address} canSeeMature={canSeeMature} picking={picking}
          coverId={shown?.id ?? null} saving={pick.isPending} onPick={id => pick.mutate(id)} textColor={ink2} />
      )}
    </View>
  );
}

function ArchiveItems({ address, canSeeMature, picking, coverId, saving, onPick, textColor }: {
  address: string;
  canSeeMature: boolean;
  picking: boolean;
  coverId: string | null;
  saving: boolean;
  onPick: (id: string) => void;
  textColor: string;
}) {
  const { t, i18n } = useTranslation();
  const request = useRef<symbol | null>(null);
  const openedViewer = useRef<typeof storiesState.viewer>(null);
  const archive = useInfiniteQuery({
    queryKey: ['moment-archive', address, canSeeMature],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getStoryArchive(pageParam),
    getNextPageParam: page => page.next ?? undefined,
    gcTime: 0,
    retry: false,
  });
  const more: AskForMore = useRef(undefined);
  more.current = archive.hasNextPage && !archive.isFetching && !archive.isError ? () => archive.fetchNextPage() : undefined;
  const endAhead = useEndAhead(more, true);
  useEffect(() => () => {
    request.current = null;
    if (openedViewer.current && storiesState.viewer === openedViewer.current) closeStoryViewer();
  }, []);
  const open = async (id: string) => {
    const token = Symbol();
    request.current = token;
    try {
      const { author, item } = await getStory(id, true);
      if (request.current !== token) return;
      if (author?.address.toLowerCase() !== address || item.address.toLowerCase() !== address
        || item.status !== 'ready' || (item.isMature && !canSeeMature)) throw new Error();
      openStoryViewer([{ author, own: true, following: false, seen: true, latestAt: item.createdAt, items: [item] }], 0, true);
      openedViewer.current = storiesState.viewer;
    } catch {
      if (request.current === token) {
        toastError(t('stories.originalUnavailable', { defaultValue: 'The original story is no longer available.' }));
        void archive.refetch();
      }
    }
  };
  const items = archive.data?.pages.flatMap(page => page.items)
    .filter(item => item.address.toLowerCase() === address && (!item.isMature || canSeeMature)) ?? [];
  const lang = i18n.language?.replace('_', '-');
  return (
    <ScrollView horizontal {...endAhead} showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'flex-start', gap: 8, paddingVertical: 8 }}>
      {items.map(item => {
        const created = new Date(item.createdAt);
        const date = created.toLocaleDateString(lang);
        const day = created.toLocaleDateString(lang, { day: 'numeric' });
        const month = created.toLocaleDateString(lang, { month: 'short' });
        const stats = ([
          [item.viewCount, t('stories.viewsCount', { count: item.viewCount ?? 0, formatted: formatCount(item.viewCount) })],
          [item.likeCount, t('postInfo.likes', { defaultValue: 'Likes' })],
          [item.replyCount, t('stories.replies')],
        ] as const).filter(([count]) => typeof count === 'number');
        const label = [date, ...stats.map(([count, l], i) => i === 0 ? l : l + ' ' + formatCount(count))].join(', ');
        const still = momentStill(item);
        const isCover = item.id === coverId;
        return (
          <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={picking ? { selected: isCover, disabled: saving } : undefined}
            disabled={picking && saving}
            onPress={() => picking ? onPick(item.id) : void open(item.id)}
            style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
            <View style={{ width: 96, height: 170, borderRadius: 12, overflow: 'hidden', backgroundColor: 'hsla(240,5%,10%,1)', borderWidth: picking && isCover ? 2 : 0, borderColor: '#fff' }}>
              {still
                ? <Image source={{ uri: still }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" />
                : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="film-outline" size={22} color="hsla(0,0%,100%,0.7)" /></View>}
              <View style={{ position: 'absolute', top: 8, left: 8, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 4, alignItems: 'center', backgroundColor: 'hsla(0,0%,0%,0.6)' }}>
                <Text style={{ color: 'hsla(0,0%,100%,1)', fontSize: 11, fontWeight: '700', lineHeight: 12 }}>{day}</Text>
                <Text style={{ color: 'hsla(0,0%,100%,0.85)', fontSize: 9, fontWeight: '600', lineHeight: 11 }}>{month}</Text>
              </View>
              {stats.length > 0 && (
                <View style={{ position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'hsla(0,0%,0%,0.45)', borderRadius: 8, paddingHorizontal: 5, paddingVertical: 2 }}>
                  <Ionicons name="eye-outline" size={12} color="hsla(0,0%,100%,1)" />
                  <Text style={{ color: 'hsla(0,0%,100%,1)', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatCount(stats[0][0])}</Text>
                </View>
              )}
              {picking && isCover && (
                <View style={{ position: 'absolute', top: 8, right: 8, width: 20, height: 20, borderRadius: 10, backgroundColor: 'hsla(0,0%,100%,1)', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="checkmark" size={14} color="hsla(0,0%,0%,1)" />
                </View>
              )}
            </View>
          </Pressable>
        );
      })}
      {archive.isLoading && <ActivityIndicator color="#A1A1AA" accessibilityLabel={t('common.loading')} style={{ alignSelf: 'center' }} />}
      {!items.length && archive.isSuccess && <Text style={{ color: textColor, alignSelf: 'center' }}>{t('nftMarket.noActivity')}</Text>}
      {(archive.isError || archive.hasNextPage) && (
        <Pressable accessibilityRole="button" disabled={archive.isFetching} className="px-3 py-2" style={{ alignSelf: 'center' }}
          onPress={() => archive.hasNextPage ? void archive.fetchNextPage() : void archive.refetch()}>
          <Text style={{ color: textColor }}>{t(archive.isError ? 'common.retry' : 'common.loadMore')}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
