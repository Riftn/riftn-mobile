import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Grid } from '../components/Grid';
import { PillRow, type Pill } from '../components/PillRow';
import { PosterCard } from '../components/PosterCard';
import { Txt } from '../components/Txt';
import { Loading, ErrorState } from '../components/States';
import {
  getFeed,
  isPlayableOnTv,
  creatorName,
  resolveViewCount,
  type FeedSortBy,
  type FeedPostType,
} from '../services/feed.service';
import { posterUrl } from '../lib/media';
import { openFeedItem, openShorts } from '../lib/open';
import { useGrid } from '../lib/useGrid';
import { colors, spacing, OVERSCAN, STAGE_INSET } from '../config/theme';
import type { RootStackParamList } from '../navigation/types';
import { t } from '../lib/i18n';

const COLUMNS = 4;
const PAGE_SIZE = 24;

interface Lane {
  id: string;
  label: string;
  postType: FeedPostType;
  sortBy: FeedSortBy;
  range?: 'day' | 'week' | 'month' | 'year';
}

/**
 * Every lane names an explicit `postType` from the API's allow-list.
 *
 * Never widen one of these to pick up a new kind of content: the backend's feed
 * filter is `if (contentFilter[postType]) …`, so an unrecognised value applies
 * NO filter and quietly returns the entire feed. A lane labelled "Music" that
 * silently fills with videos is worse than a lane that does not exist yet.
 */
const LANES: Lane[] = [
  { id: 'trending', label: 'Trending', postType: 'video', sortBy: 'score', range: 'week' },
  { id: 'new', label: 'Newest', postType: 'video', sortBy: 'createdAt' },
  { id: 'views', label: 'Most watched', postType: 'video', sortBy: 'views' },
  { id: 'liked', label: 'Most liked', postType: 'video', sortBy: 'likes' },
  { id: 'clips', label: 'Quick clips', postType: 'short', sortBy: 'createdAt' },
];

/** The Shorts section: vertical clips only, newest and most watched. */
const SHORT_LANES: Lane[] = [
  { id: 'shorts-new', label: 'Newest', postType: 'short', sortBy: 'createdAt' },
  { id: 'shorts-trending', label: 'Trending', postType: 'short', sortBy: 'score', range: 'week' },
  { id: 'shorts-views', label: 'Most watched', postType: 'short', sortBy: 'views' },
];
const SHORT_COLUMNS = 5;

export function VideosScreen({ mode = 'videos' }: { mode?: 'videos' | 'shorts' } = {}) {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const shorts = mode === 'shorts';
  const lanes = shorts ? SHORT_LANES : LANES;
  const [laneId, setLaneId] = useState(lanes[0].id);
  const lane = lanes.find((l) => l.id === laneId) ?? lanes[0];
  const columns = shorts ? SHORT_COLUMNS : COLUMNS;
  const { cellWidth, cellHeight } = useGrid(columns, shorts ? 9 / 16 : 16 / 9);

  const query = useInfiniteQuery({
    queryKey: ['feed', 'grid', lane.id],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      getFeed({
        postType: lane.postType,
        sortBy: lane.sortBy,
        range: lane.range,
        page: pageParam,
        limit: PAGE_SIZE,
      }),
    getNextPageParam: (last) =>
      last.pagination?.hasMore ? (last.pagination.page ?? 1) + 1 : undefined,
  });

  const items = useMemo(
    () => (query.data?.pages ?? []).flatMap((p) => p.result).filter(isPlayableOnTv),
    [query.data],
  );

  const pills: Pill[] = lanes.map((l) => ({ id: l.id, label: l.label }));

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Txt variant="title">{shorts ? t('Shorts') : t('Videos')}</Txt>
        <PillRow inset={false} pills={pills} activeId={laneId} onSelect={setLaneId} autoFocusFirst />
      </View>

      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorState detail={(query.error as Error)?.message} onRetry={() => void query.refetch()} />
      ) : (
        <Grid
          inset={false}
          data={items}
          columns={columns}
          itemWidth={cellWidth}
          itemHeight={cellHeight}
          keyExtractor={(item, i) => String(item.tokenId ?? i)}
          emptyLabel="No videos in this lane yet"
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          footer={
            query.isFetchingNextPage ? (
              <View style={styles.footer}>
                <Txt variant="meta" color={colors.mutedForeground}>{t('Loading more…')}</Txt>
              </View>
            ) : null
          }
          renderItem={(item) => (
            <PosterCard
              title={item.name || t('Untitled')}
              fixedEdge
              translate
              imageUrl={posterUrl(item, cellWidth)}
              durationSeconds={item.videoDuration}
              subtitle={creatorName(item)}
              views={resolveViewCount(item)}
              width={cellWidth}
              height={cellHeight}
              onPress={() =>
                lane.postType === 'short'
                  ? openShorts(
                      navigation,
                      items,
                      item,
                      query.hasNextPage ? (query.data?.pages.length ?? 1) + 1 : undefined,
                    )
                  : openFeedItem(navigation, item, items)
              }
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // One left edge for the heading, first filter and first thumbnail.
    paddingLeft: STAGE_INSET,
    // Transparent: BrowseScreen paints the theme behind every section.
    backgroundColor: 'transparent',
  },
  header: {
    paddingTop: OVERSCAN.y,
    gap: spacing.xs,
  },
  footer: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
});
