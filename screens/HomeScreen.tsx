import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Hero } from '../components/Hero';
import { Rail } from '../components/Rail';
import { PosterCard } from '../components/PosterCard';
import { ChannelCard } from '../components/ChannelCard';
import { Loading, ErrorState } from '../components/States';
import {
  getFeed,
  getSavedPosts,
  isPlayableOnTv,
  creatorName,
  postTitle,
  resolveViewCount,
  type FeedItem,
} from '../services/feed.service';
import { getStreamBuckets } from '../services/live.service';
import { getMomentShelf } from '../services/moments.service';
import { getChannelsByCountry } from '../services/liveTv.service';
import { WORLD_CHANNELS_ENABLED } from '../lib/storefront';
import { cdnPath, posterUrl, liveThumbnail } from '../lib/media';
import { openCreator, openFeedItem, openResume, openStream, openChannel, openReplay, openShorts } from '../lib/open';
import { timeAgo, duration } from '../lib/format';
import { musicPlayback } from '../lib/musicPlayback';
import { homeRows } from '../lib/homeRows';
import { useResumeShelf } from '../lib/useResumeShelf';
import { useAuth } from '../contexts/AuthContext';
import { colors, spacing, cardSize, OVERSCAN } from '../config/theme';
import type { NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import { t } from '../lib/i18n';

const POSTER_WIDTH = cardSize.wide.width;

/**
 * The home screen.
 *
 * Rails are assembled from independent queries rather than one aggregate call,
 * because there is no aggregate endpoint and inventing one client-side would
 * mean the slowest source gates the whole screen. Each rail renders when its
 * own data lands; the page is useful as soon as the first one does.
 *
 * A rail with nothing in it is not rendered at all — `Rail` returns null on an
 * empty list. That matters more here than it looks: livestreams are genuinely
 * rare (twenty streams have ever been created and none were live when this was
 * built), so "Live now" is empty most of the day, and a header sitting over
 * blank space reads as a broken app rather than a quiet evening.
 */
export function HomeScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { user, isSignedIn } = useAuth();
  const resumeShelf = useResumeShelf();

  const trending = useQuery({
    queryKey: ['feed', 'trending'],
    queryFn: () => getFeed({ postType: 'video', sortBy: 'score', range: 'week', limit: 20 }),
  });

  const fresh = useQuery({
    queryKey: ['feed', 'fresh'],
    queryFn: () => getFeed({ postType: 'video', sortBy: 'createdAt', limit: 20 }),
  });

  const clips = useQuery({
    queryKey: ['feed', 'clips'],
    queryFn: () => getFeed({ postType: 'short', sortBy: 'createdAt', limit: 20 }),
  });

  const streams = useQuery({
    queryKey: ['live', 'buckets'],
    queryFn: getStreamBuckets,
    // Live status is the one thing on this screen that goes stale in minutes.
    staleTime: 60_000,
  });

  const channels = useQuery({
    queryKey: ['tv', 'channels', 'all'],
    queryFn: () => getChannelsByCountry('all', 24),
    enabled: WORLD_CHANNELS_ENABLED,
    staleTime: 5 * 60 * 1000,
  });

  // The one rail that only exists for a signed-in viewer, and the reason
  // signing in on a TV is worth the typing. Keyed by address so switching
  // accounts cannot show the previous one's shelf.
  const saved = useQuery({
    queryKey: ['feed', 'saved', user?.address ?? ''],
    queryFn: () => getSavedPosts({ address: user?.address }),
    enabled: isSignedIn,
    staleTime: 60_000,
  });

  // Moments, the 24-hour photos and clips on the shelf above the feed on the
  // site and in the app. Public ones show signed out too.
  const moments = useQuery({
    queryKey: ['moments', 'shelf', user?.address ?? ''],
    queryFn: getMomentShelf,
    staleTime: 60_000,
  });

  // The same "Following" feed the site and the phone app offer, as a rail.
  const showFollowing = isSignedIn && !!user?.address;
  const following = useQuery({
    queryKey: ['feed', 'following', user?.address ?? ''],
    queryFn: () => getFeed({ followingOnly: true, sortBy: 'createdAt', limit: 20 }),
    enabled: showFollowing,
    staleTime: 60_000,
  });

  const trendingItems = useMemo(
    () => (trending.data?.result ?? []).filter(isPlayableOnTv),
    [trending.data],
  );
  const { freshItems, clipItems, followingItems } = useMemo(
    () => homeRows(
      fresh.data?.result ?? [],
      clips.data?.result ?? [],
      showFollowing ? following.data?.result ?? [] : [],
    ),
    [fresh.data, clips.data, following.data, showFollowing],
  );
  const savedItems = useMemo(() => (saved.data ?? []).filter(isPlayableOnTv), [saved.data]);

  const featured: FeedItem | undefined = trendingItems[0] ?? freshItems[0];
  const [resume, ...resumeRow] = resumeShelf;
  const creator = resume
    ? { address: resume.params.creatorAddress, name: resume.params.creatorName }
    : { address: featured?.minter ?? featured?.minterUser?.address, name: featured && creatorName(featured) };
  const creatorActions = creator.address
    ? [{ label: t('View creator'), onPress: () => openCreator(navigation, creator) }]
    : [];
  const liveNow = streams.data?.live ?? [];
  const replays = streams.data?.replay ?? [];

  if (!resume && trending.isLoading && fresh.isLoading) return <Loading label={t('Loading Riftn')} />;

  if (!resume && trending.isError && fresh.isError) {
    return (
      <ErrorState
        detail={(trending.error as Error)?.message}
        onRetry={() => {
          void trending.refetch();
          void fresh.refetch();
        }}
      />
    );
  }

  // Initial focus goes to the hero's Play button when there is a hero, and to
  // the first rail otherwise. Exactly one element may claim it — two elements
  // both asking for preferred focus is a coin toss the user watches happen.
  const heroClaimsFocus = !!resume || !!featured;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {resume ? (
        <Hero
          title={resume.params.title}
          imageUrl={resume.params.poster}
          creator={resume.params.creatorName}
          description={resume.duration > 0
            ? t('{time} left', { time: duration(Math.max(0, resume.duration - resume.position)) })
            : t('Continue watching')}
          actions={[
            { label: t('Resume'), autoFocus: true, onPress: () => openResume(navigation, resume.params, resumeShelf.map(item => item.params)) },
            ...creatorActions,
          ]}
        />
      ) : featured && (
        <Hero
          title={featured.name || 'Riftn'}
          imageUrl={posterUrl(featured, 1280)}
          creator={creatorName(featured)}
          views={resolveViewCount(featured)}
          actions={[
            {
              label: t('Play'),
              autoFocus: true,
              onPress: () => openFeedItem(navigation, featured, trendingItems.length ? trendingItems : freshItems),
            },
            ...creatorActions,
          ]}
        />
      )}

      <View style={styles.rails}>
        <Rail
          title={t('Continue watching')}
          data={resumeRow}
          itemWidth={POSTER_WIDTH}
          itemHeight={cardSize.wide.height}
          keyExtractor={(entry) => entry.id}
          renderItem={(entry, index, api) => (
            <PosterCard
              title={entry.params.title}
              imageUrl={entry.params.poster}
              durationSeconds={entry.duration}
              progress={entry.duration > 0 ? entry.position / entry.duration : 0}
              subtitle={
                entry.duration > 0
                  ? t('{time} left', { time: duration(Math.max(0, entry.duration - entry.position)) })
                  : entry.params.creatorName
              }
              width={POSTER_WIDTH}
              onPress={() => openResume(navigation, entry.params, resumeRow.map(item => item.params))}
              onFocus={() => api.focusIndex(index)}
            />
          )}
        />

        <Rail
          title={t('Trending this week')}
          data={trendingItems}
          itemWidth={POSTER_WIDTH}
          itemHeight={cardSize.wide.height}
          autoFocusFirst={!heroClaimsFocus}
          keyExtractor={(item, i) => String(item.tokenId ?? i)}
          renderItem={(item, index, api) => (
            <PosterCard
              title={item.name || t('Untitled')}
              translate
              imageUrl={posterUrl(item, POSTER_WIDTH)}
              durationSeconds={item.videoDuration}
              subtitle={creatorName(item)}
              views={resolveViewCount(item)}
              width={POSTER_WIDTH}
              onPress={() => openFeedItem(navigation, item, trendingItems)}
              onFocus={() => api.focusIndex(index)}
              autoFocus={api.autoFocus}
            />
          )}
        />

        {/* Then the shelf you built yourself, which beats anything the
            platform picked for you. */}
        <Rail
          title={t('Saved')}
          data={savedItems}
          itemWidth={POSTER_WIDTH}
          itemHeight={cardSize.wide.height}
          keyExtractor={(item, i) => String(item.tokenId ?? i)}
          renderItem={(item, index, api) => (
            <PosterCard
              title={item.name || t('Untitled')}
              translate
              imageUrl={posterUrl(item, POSTER_WIDTH)}
              durationSeconds={item.videoDuration}
              subtitle={creatorName(item)}
              views={resolveViewCount(item)}
              width={POSTER_WIDTH}
              onPress={() => openFeedItem(navigation, item, savedItems)}
              onFocus={() => api.focusIndex(index)}
            />
          )}
        />

        <Rail
          title={t('Moments')}
          subtitle={t('Up for 24 hours')}
          data={moments.data ?? []}
          itemWidth={cardSize.tall.width}
          itemHeight={cardSize.tall.height}
          keyExtractor={(entry) => entry.author.address}
          renderItem={(entry, index, api) => {
            const latest = entry.items[entry.items.length - 1];
            return (
              <PosterCard
                title={entry.author.displayName || entry.author.username || 'Riftn'}
                imageUrl={latest?.posterUrl || latest?.mediaUrl || undefined}
                subtitle={entry.items.length > 1 ? `${t('{n} Moments', { n: entry.items.length })}  ·  ${timeAgo(entry.latestAt)}` : timeAgo(entry.latestAt)}
                tag={entry.seen ? undefined : t('New')}
                width={cardSize.tall.width}
                height={cardSize.tall.height}
                onPress={() => {
                  musicPlayback.stop();
                  navigation.navigate('Moments', { entries: moments.data ?? [], index });
                }}
                onFocus={() => api.focusIndex(index)}
              />
            );
          }}
        />

        <Rail
          title={t('From people you follow')}
          compactTitle
          data={followingItems}
          itemWidth={POSTER_WIDTH}
          itemHeight={cardSize.wide.height}
          keyExtractor={(item, i) => String(item.tokenId ?? `index:${i}`)}
          renderItem={(item, index, api) => (
            <PosterCard
              title={item.name || t('Untitled')}
              translate
              imageUrl={posterUrl(item, POSTER_WIDTH)}
              durationSeconds={item.videoDuration}
              subtitle={creatorName(item)}
              views={resolveViewCount(item)}
              width={POSTER_WIDTH}
              onPress={() => openFeedItem(navigation, item, followingItems)}
              onFocus={() => api.focusIndex(index)}
            />
          )}
        />

        {liveNow.length > 0 && (
          <Rail
            title={t('Live now')}
            subtitle={t('{n} streaming', { n: liveNow.length })}
            data={liveNow}
            itemWidth={POSTER_WIDTH}
            itemHeight={cardSize.wide.height}
            keyExtractor={(s) => s._id}
            renderItem={(stream, index, api) => (
              <PosterCard
                title={stream.title || t('Untitled stream')}
                translate
                imageUrl={liveThumbnail(stream)}
                subtitle={stream.account?.displayName || stream.account?.username}
                views={stream.totalViews}
                live
                width={POSTER_WIDTH}
                onPress={() => openStream(navigation, stream)}
                onFocus={() => api.focusIndex(index)}
              />
            )}
          />
        )}

        <Rail
          title={t('New on Riftn')}
          data={freshItems}
          itemWidth={POSTER_WIDTH}
          itemHeight={cardSize.wide.height}
          keyExtractor={(item, i) => String(item.tokenId ?? `index:${i}`)}
          renderItem={(item, index, api) => (
            <PosterCard
              title={item.name || t('Untitled')}
              translate
              imageUrl={posterUrl(item, POSTER_WIDTH)}
              durationSeconds={item.videoDuration}
              subtitle={creatorName(item)}
              views={resolveViewCount(item)}
              width={POSTER_WIDTH}
              onPress={() => openFeedItem(navigation, item, freshItems)}
              onFocus={() => api.focusIndex(index)}
            />
          )}
        />

        <Rail
          title={t('Quick clips')}
          subtitle={t('Under a minute')}
          data={clipItems}
          itemWidth={POSTER_WIDTH}
          itemHeight={cardSize.wide.height}
          keyExtractor={(item, i) => String(item.tokenId ?? `index:${i}`)}
          renderItem={(item, index, api) => (
            <PosterCard
              title={item.name || t('Untitled')}
              translate
              imageUrl={posterUrl(item, POSTER_WIDTH)}
              durationSeconds={item.videoDuration}
              subtitle={creatorName(item)}
              views={resolveViewCount(item)}
              width={POSTER_WIDTH}
              onPress={() => openShorts(navigation, clipItems, item, 2)}
              onFocus={() => api.focusIndex(index)}
            />
          )}
        />

        <Rail
          title={t('Live TV')}
          subtitle={t('Free channels worldwide')}
          data={channels.data ?? []}
          itemWidth={cardSize.square.width}
          itemHeight={cardSize.square.height}
          keyExtractor={(c) => c.id}
          renderItem={(channel, index, api) => (
            <ChannelCard
              channel={channel}
              onPress={() => openChannel(navigation, channel, channels.data ?? [])}
              onFocus={() => api.focusIndex(index)}
            />
          )}
        />

        <Rail
          title={t('Recent lives')}
          data={replays}
          itemWidth={POSTER_WIDTH}
          itemHeight={cardSize.wide.height}
          keyExtractor={(r) => r.stream._id}
          renderItem={(replay, index, api) => (
            <PosterCard
              title={postTitle(replay.item, replay.stream.title || t('Live replay'))}
              translate
              imageUrl={
                liveThumbnail(replay.stream) ||
                (replay.item.imageUrl ? cdnPath(replay.item.imageUrl) : '')
              }
              durationSeconds={replay.durationSeconds}
              subtitle={`${creatorName(replay.item)} · ${timeAgo(replay.stream.startedAt || replay.item.createdAt)}`}
              views={replay.stream.totalViews ?? resolveViewCount(replay.item)}
              width={POSTER_WIDTH}
              onPress={() => openReplay(navigation, replay)}
              onFocus={() => api.focusIndex(index)}
            />
          )}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // Transparent: BrowseScreen paints the theme behind every section.
    backgroundColor: 'transparent',
  },
  content: {
    paddingBottom: OVERSCAN.y + spacing.xxl,
  },
  rails: {
    // Pulled up into the hero's fade so the first rail starts on the gradient,
    // not a hard edge, while keeping a clear gap under the hero's buttons.
    marginTop: -spacing.sm,
  },
});
