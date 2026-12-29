import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import { ScreenNames } from '../../navigation/ScreenNames';
import { getQuotePosts } from '../../services/repost.service';

export function LyricSongs({ tokenId, viewer, onMakeSong }: {
  tokenId: number | string;
  viewer: string;
  onMakeSong: () => void;
}) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const quotes = useInfiniteQuery({
    queryKey: ['lyric-songs', String(tokenId), viewer],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => getQuotePosts({ tokenId, page: pageParam, limit: 50 }),
    getNextPageParam: (page, _, pageNumber) => page.pagination?.hasMore ? pageNumber + 1 : undefined,
  });
  const songs = quotes.data?.pages.flatMap(page => page.result).filter(post =>
    post.streamInfo?.lyricSong === true && !post.quoteRevoked && ['audio', 'feed-audio'].includes(post.postType)
  ) ?? [];
  return (
    <View className="my-3 gap-2">
      <Pressable accessibilityRole="button" onPress={onMakeSong} className="self-start bg-white px-4 py-2 rounded-[10px]">
        <Text className="text-black font-semibold">{t('lyricSongs.make', { defaultValue: 'Make a song' })}</Text>
      </Pressable>
      {songs.length > 0 && (
        <>
          <Text className="text-white font-semibold">{t('lyricSongs.row', { defaultValue: 'Songs from these lyrics' })}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {songs.map(song => (
              <Pressable key={song.tokenId} accessibilityRole="button" className="mr-2 rounded-[10px] border border-white/15 px-3 py-2"
                style={{ maxWidth: 210 }} onPress={() => navigation.navigate(ScreenNames.FeedDetail, { postId: String(song.tokenId) })}>
                <Text className="text-white" numberOfLines={1}>{song.name?.trim() || song.description}</Text>
                <Text className="text-white/60" numberOfLines={1}>@{song.minterUsername || song.minterUser?.username || song.minter}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
      {quotes.isError ? (
        <Pressable onPress={() => void quotes.refetch()}>
          <Text className="text-white">{t('lyricSongs.retry', { defaultValue: 'Retry songs' })}</Text>
        </Pressable>
      ) : quotes.hasNextPage && (
        <Pressable disabled={quotes.isFetchingNextPage} onPress={() => void quotes.fetchNextPage()}>
          <Text className="text-white">{t('lyricSongs.more', { defaultValue: 'Find more songs' })}</Text>
        </Pressable>
      )}
    </View>
  );
}
