import { MusicThumbnail } from '../components/MusicThumbnail';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type RouteProp,
} from '@react-navigation/native';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Grid } from '../components/Grid';
import { PosterCard } from '../components/PosterCard';
import { Txt } from '../components/Txt';
import { Focusable } from '../components/Focusable';
import { Loading, EmptyState } from '../components/States';
import { ThemeBackdrop } from '../components/ThemeBackdrop';
import { getAccountInfo } from '../services/user.service';
import { getFollowStatus, setFollowing, type FollowStatus } from '../services/engagement.service';
import { getFeed, isPlayableOnTv, resolveViewCount } from '../services/feed.service';
import { useAuth } from '../contexts/AuthContext';
import { posterUrl } from '../lib/media';
import { Avatar } from '../components/Avatar';
import { useRings } from '../services/rings.service';
import { openFeedItem } from '../lib/open';
import { useGrid } from '../lib/useGrid';
import { formatCount } from '../lib/format';
import { buttonPad, colors, radius, spacing, OVERSCAN, STAGE_INSET, s } from '../config/theme';
import type { RootStackParamList } from '../navigation/types';
import { t } from '../lib/i18n';

const COLUMNS = 4;
const PAGE_SIZE = 24;

/**
 * A creator's page: who they are, and everything they have posted.
 *
 * The catalogue comes from `/feed?minter=<address>` rather than a dedicated
 * profile-posts endpoint, which means it arrives already filtered, sorted and
 * paginated exactly like every other rail in the app — one code path, one set of
 * quirks, and a post that is playable on the home screen is playable here.
 *
 * The Follow button is the second thing a television can write, after reacting,
 * and for the same reason: it is a bearer-token call with no wallet anywhere
 * near it. It is hidden entirely when signed out rather than shown and then
 * refused, because the recovery from a sign-in wall on a remote is expensive
 * enough that it should never be sprung on someone.
 */
export function CreatorScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Creator'>>();
  const { handle, name } = route.params;
  const { user, isSignedIn } = useAuth();
  const { cellWidth, cellHeight } = useGrid(COLUMNS, 16 / 9);

  const profile = useQuery({
    queryKey: ['creator', handle],
    queryFn: () => getAccountInfo(handle),
    staleTime: 5 * 60 * 1000,
  });

  // The address the feed filter needs. It can arrive on the route (from a feed
  // item, which always carries `minter`) or only from the profile lookup (when
  // navigating by username), so the query waits for whichever turns up.
  const address = route.params.address ?? profile.data?.address;
  const ringFor = useRings([address]);

  const posts = useInfiniteQuery({
    queryKey: ['creator', 'posts', address ?? ''],
    initialPageParam: 1,
    enabled: !!address,
    queryFn: ({ pageParam }) =>
      getFeed({ minter: address, sortBy: 'createdAt', page: pageParam, limit: PAGE_SIZE }),
    getNextPageParam: (last) =>
      last.pagination?.hasMore ? (last.pagination.page ?? 1) + 1 : undefined,
  });

  const items = useMemo(
    () => (posts.data?.pages ?? []).flatMap((p) => p.result).filter(isPlayableOnTv),
    [posts.data],
  );

  if (profile.isLoading) return <Loading label={name ? t('Loading {name}', { name }) : t('Loading creator')} />;

  const account = profile.data;
  const displayName = account?.displayName || account?.username || name || t('Creator');

  return (
    <View style={styles.root}>
      <ThemeBackdrop />
      <Grid
        data={items}
        columns={COLUMNS}
        itemWidth={cellWidth}
        itemHeight={cellHeight}
        keyExtractor={(item, i) => String(item.tokenId ?? i)}
        emptyLabel={posts.isLoading ? t('Loading…') : t('{name} has not posted any video yet', { name: displayName })}
        onEndReached={() => {
          if (posts.hasNextPage && !posts.isFetchingNextPage) void posts.fetchNextPage();
        }}
        header={
          <View style={styles.header}>
            <Avatar uri={account?.avatarImageUrl} size={s(64)} ring={ringFor(address)} />

            <View style={styles.headerText}>
              <Txt variant="title" numberOfLines={1}>
                {displayName}
              </Txt>
              <Txt variant="meta" color={colors.mutedForeground}>
                {[
                  account?.username ? `@${account.username}` : null,
                  t('{n} followers', { n: formatCount(account?.followers ?? 0) }),
                ]
                  .filter(Boolean)
                  .join('  ·  ')}
              </Txt>
              {!!account?.aboutMe && (
                <Txt variant="meta" color={colors.neutrals[300]} numberOfLines={2}>
                  {account.aboutMe}
                </Txt>
              )}
            </View>

            {isSignedIn && !!address && address !== user?.address && (
              <FollowButton key={JSON.stringify([user?.address, address])} myAddress={user?.address} targetAddress={address} />
            )}
          </View>
        }
        renderItem={(item, _index, autoFocus) => (
          <PosterCard
            title={item.name || t('Untitled')}
            translate
            imageUrl={posterUrl(item, cellWidth)}
            durationSeconds={item.videoDuration}
            views={resolveViewCount(item)}
            width={cellWidth}
            height={cellHeight}
            onPress={() => openFeedItem(navigation, item, items)}
            autoFocus={autoFocus}
          />
        )}
      />
      <MusicThumbnail />
    </View>
  );
}

/**
 * Follow state is read once and then owned locally.
 *
 * `/request_follow` is a **GET that mutates**, and re-reading `is_following`
 * after every toggle would be a second round-trip to learn what the toggle
 * already told us. A failure reverts, which is the only case where the server
 * and the button can disagree.
 */
function FollowButton({
  myAddress,
  targetAddress,
}: {
  myAddress?: string;
  targetAddress: string;
}) {
  const [pending, setPending] = useState(false);
  const [override, setOverride] = useState<FollowStatus | null>(null);
  const busy = useRef(false);
  const client = useQueryClient();
  const key = useMemo(() => ['creator', 'following', myAddress, targetAddress] as const, [myAddress, targetAddress]);

  const known = useQuery({
    queryKey: key,
    enabled: !!myAddress,
    queryFn: () => getFollowStatus(targetAddress),
    staleTime: 60_000,
  });

  const status: FollowStatus = override ?? known.data ?? 'none';

  const toggle = useCallback(async () => {
    if (!myAddress || busy.current) return;
    busy.current = true;
    const next = status === 'none';
    setPending(true);
    setOverride(next ? 'following' : 'none');
    try {
      const result = await setFollowing(myAddress, targetAddress, next);
      void client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, result);
      setOverride(null);
    } catch {
      setOverride(null);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [client, key, myAddress, status, targetAddress]);

  const label =
    status === 'following' ? t('Following') : status === 'requested' ? t('Requested') : t('Follow');

  return (
    <Focusable onPress={toggle} scaleOnFocus={false} ring={false} borderRadius={radius.button}>
      {(focused) => (
        <View style={[styles.follow, focused && styles.followFocused, pending && styles.followBusy]}>
          <Ionicons
            name={status === 'none' ? 'person-add-outline' : 'checkmark'}
            size={s(20)}
            color={focused ? colors.controlFocusedForeground : colors.foreground}
          />
          <Txt variant="card" color={focused ? colors.controlFocusedForeground : colors.foreground}>
            {label}
          </Txt>
        </View>
      )}
    </Focusable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: OVERSCAN.y,
    // No horizontal padding here. `Grid` pads its own content, and `useGrid`
    // budgets for exactly that one inset — padding the root as well made every
    // row one STAGE_INSET wider than the space it had, clipping the rightmost
    // column. The header sits inside the grid, so it is inset already.
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingBottom: spacing.lg,
  },
  headerText: {
    flex: 1,
    gap: s(2),
  },
  follow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...buttonPad,
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.control,
  },
  followFocused: {
    backgroundColor: colors.controlFocused,
    borderColor: colors.borderFocused,
  },
  followBusy: {
    opacity: 0.55,
  },
});
