import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'vm';
import ts from 'typescript';
import { isAudioPostItem, isLiveItem } from '../../services/feed.unified.service';
import { shortsBatchIndex } from '../../libs/shortsRotation';

// The feed module cannot be imported here: @shopify/flash-list throws at import
// time without the new architecture, which Jest never has. The pieces below
// are cut out of the source and run on their own instead.
const root = resolve(__dirname, '../..');
const feed = readFileSync(resolve(root, 'components/Home/InfiniteVideoFeed.tsx'), 'utf8');
const card = readFileSync(resolve(root, 'components/Home/FeedCard.tsx'), 'utf8');
const header = readFileSync(resolve(root, 'hooks/useCollapsibleHeader.ts'), 'utf8');
const en = JSON.parse(readFileSync(resolve(root, 'i18n/locales/en.json'), 'utf8'));

function slice(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`source moved: ${start} .. ${end}`);
  return source.slice(from, to);
}

function run(code: string, context: Record<string, unknown>): any {
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  // Host Set/Map, so results compare equal to the ones built in the tests.
  return runInNewContext(js, { Set, Map, ...context });
}

const resolveContentType = run(
  slice(card, 'export function resolveContentType', 'interface FeedCardProps').replace(/^export /, '') +
    '\nresolveContentType',
  { isAudioPostItem },
);

function moduleScope(os = 'android') {
  const Animated = { createAnimatedComponent: jest.fn((component: unknown) => ({ animated: component })) };
  const FlashList = { name: 'FlashList' };
  const scope = run(
    slice(feed, 'type FeedRow =', '// One row. Subscribes') +
      '\n({ feedRowKey, feedRowType, HEADER_ROW, SUGGESTED_ROW, SUGGEST_AFTER_INDEX, AnimatedFlashList,' +
      ' NO_ROWS, rowsForList, heldOffset, firstPostIndex, MAX_POOLED_CELLS })',
    {
      Animated,
      FlashList,
      Platform: { OS: os },
      React: {},
      StyleSheet: { create: (styles: unknown) => styles },
      resolveContentType,
      TAB_BAR_CONTENT_INSET: 0,
      MAINTAIN_POSITION: { autoscrollToTopThreshold: 100 },
    },
  );
  return { ...scope, Animated, FlashList };
}

describe('home feed on FlashList: module scope', () => {
  it('limits the Android recycle pool while retaining the iOS buffer', () => {
    expect(moduleScope('android').MAX_POOLED_CELLS).toBe(6);
    expect(moduleScope('ios').MAX_POOLED_CELLS).toBe(10);
  });

  it('wraps FlashList for Reanimated once, outside the component', () => {
    const { Animated, FlashList, AnimatedFlashList } = moduleScope();
    expect(Animated.createAnimatedComponent).toHaveBeenCalledTimes(1);
    expect(Animated.createAnimatedComponent).toHaveBeenCalledWith(FlashList);
    expect(AnimatedFlashList).toEqual({ animated: FlashList });
    // A wrapper built during render is a new component type every render, and
    // the list remounts (the #925 failure, reverted in #930).
    expect(feed.match(/createAnimatedComponent\(/g)).toHaveLength(1);
    expect(feed.indexOf('createAnimatedComponent(')).toBeLessThan(feed.indexOf('export const InfiniteVideoFeed'));
    expect(feed).not.toContain('Animated.FlatList');
    expect(feed).not.toMatch(/import\s*\{[^}]*\bFlatList\b[^}]*\}\s*from "react-native"/);
    expect(feed).toContain('import { FlashList, type FlashListRef, type ListRenderItem, type ViewToken } from "@shopify/flash-list";');
  });

  it('keys a post by its id, so a page shift does not rename it', () => {
    const { feedRowKey } = moduleScope();
    expect(feedRowKey({ tokenId: 42, __listKey: '42-a-p0-i3' })).toBe('post-42');
    expect(feedRowKey({ tokenId: 42, __listKey: '42-a-p1-i0' })).toBe('post-42');
    expect(feedRowKey({ id: 'abc', __listKey: 'x' })).toBe('post-abc');
    expect(feedRowKey({ postType: 'live', stream: { tokenId: 7 }, __listKey: 'x' })).toBe('post-7');
    expect(feedRowKey({ __listKey: 'auto-nocreated-p0-i1' })).toBe('auto-nocreated-p0-i1');
    // The boosted copy never shares a key with the organic row it replaced.
    expect(feedRowKey({ tokenId: 42, __boosted: true, __listKey: 'boost-42-b1' })).toBe('boost-42-b1');
  });

  it('keeps the video cell when a fraction mint refresh omits the post type', () => {
    const { feedRowType } = moduleScope();
    const post = { tokenId: 42, status: 'signed', postType: 'video', videoUrl: 'videos/42.mp4', imageUrl: 'cover.jpg' };
    const minted = { ...post, status: 'minted', supply: 1000, postType: null };
    expect(feedRowType(post)).toBe('video');
    expect(feedRowType(minted)).toBe('video');
    expect(feedRowType({ ...minted, videoUrl: undefined, videoExt: 'mp4' })).toBe('video');
    expect(feedRowType({ ...minted, videoUrl: undefined })).toBe('image');
    expect(feedRowType({ ...minted, postType: 'feed-images' })).toBe('image');
  });

  it('reuses a cell only for a row of the same shape', () => {
    const { feedRowType, HEADER_ROW, SUGGESTED_ROW } = moduleScope();
    expect(feedRowType(HEADER_ROW)).toBe('header');
    expect(feedRowType(SUGGESTED_ROW)).toBe('suggested');
    expect(feedRowType({ __synthetic: 'shorts', __listKey: '__shorts-0-0' })).toBe('shorts');
    expect(feedRowType({ postType: 'video', __listKey: 'k' })).toBe('video');
    expect(feedRowType({ postType: 'short', __listKey: 'k' })).toBe('video');
    expect(feedRowType({ postType: 'live', __listKey: 'k' })).toBe('live');
    expect(feedRowType({ postType: 'feed-audio', audioUrl: 'a.mp3', __listKey: 'k' })).toBe('audio');
    expect(feedRowType({ postType: 'audio', videoDuration: 60, videoUrl: 'a.mp3', __listKey: 'k' })).toBe('audio');
    expect(feedRowType({ postType: 'feed-images', imageUrls: ['a', 'b'], __listKey: 'k' })).toBe('gallery');
    expect(feedRowType({ postType: 'feed-images', imageUrls: ['a'], __listKey: 'k' })).toBe('image');
    expect(feedRowType({ postType: 'feed-images', thumbnailUrl: 't', __listKey: 'k' })).toBe('image');
    expect(feedRowType({ postType: 'feed-text', __listKey: 'k' })).toBe('text');
  });
});

describe('Home live stream updates', () => {
  const fold = run(
    '(watchedFiltered, streams) => {\n' +
      'const useLiveStreams = () => streams, active = true, isFocused = true, surfaceActive = true;\n' +
      slice(feed, '  const liveStreams = useLiveStreams(', '  // Tiered home-feed visibility') +
      '\nreturn items; }',
    {
      useMemo: (read: () => unknown) => read(),
      isLiveItem,
      liveRowCache: new WeakMap(),
      publicPost: (stream: { hidden?: boolean }) => !stream.hidden,
      params: {},
    },
  );

  it('keeps cached posts in place when unrelated streams arrive or disappear', () => {
    const posts = Array.from({ length: 100 }, (_, tokenId) => ({ tokenId, postType: 'video' }));
    expect(fold(posts, { complete: false, byToken: new Map() })).toBe(posts);
    expect(fold(posts, { complete: true, byToken: new Map([['1', { startedAt: 1 }]]) })).toBe(posts);
    expect(fold(posts, { complete: true, byToken: new Map() })).toBe(posts);
  });

  it('still joins, updates and filters live rows without dropping unknown offline posts', () => {
    const post = { tokenId: 1, postType: 'video' };
    const live = { tokenId: 2, postType: 'live' };
    const posts = [post, live];
    const update = (stream: object) => fold(posts, { complete: true, byToken: new Map([['2', stream]]) });
    expect(fold(posts, { complete: false, byToken: new Map() })).toEqual(posts);
    expect(fold(posts, { complete: true, byToken: new Map() })).toEqual([post]);
    for (const viewers of [1, 2]) {
      const stream = { startedAt: 1, viewers };
      expect(update(stream)).toEqual([post, { ...live, stream }]);
    }
    expect(update({ startedAt: 1, hidden: true })).toEqual([post]);
    expect(update({})).toEqual([post]);
  });
});

describe('home feed on FlashList: rows', () => {
  const { HEADER_ROW, SUGGESTED_ROW, SUGGEST_AFTER_INDEX } = moduleScope();
  const build = (feedItems: unknown[], showShortsCarousel = false, shortsBatches: unknown[][] = [[{}]], holdShortsSeats = false, viewMode = 'posts') =>
    run(slice(feed, '  const listData = useMemo<FeedRow[]>(', '  // Sponsored posts belong') + '\nlistData', {
      useMemo: (fn: () => unknown) => fn(),
      gridRows: new WeakMap(),
      feedItems,
      HEADER_ROW,
      SUGGESTED_ROW,
      SUGGEST_AFTER_INDEX,
      showShortsCarousel,
      shortsBatches,
      holdShortsSeats,
      shortsRotation: { generation: 0 },
      shortsBatchIndex,
      viewMode,
      feedRowKey: (row: { tokenId?: number; __listKey: string }) => (row.tokenId != null ? `post-${row.tokenId}` : row.__listKey),
    });
  const post = (n: number) => ({ tokenId: n, __listKey: `k${n}` });

  it('keeps one header before the first post or grid row', () => {
    const posts = [0, 1, 2, 3].map(post);
    for (const mode of ['posts', 'grid', 'list']) {
      const rows = build(posts, false, [], false, mode);
      expect(rows[0]).toBe(HEADER_ROW);
      expect(rows[1]).toBeDefined();
      expect(mode === 'grid' ? rows[1].__gridItems[0] : rows[1]).toBe(posts[0]);
      expect(rows.filter((row: unknown) => row === HEADER_ROW)).toHaveLength(1);
      expect(rows).toHaveLength(mode === 'grid' ? 3 : 5);
    }
  });

  it('lays the Grid view out three posts a row, without the rails', () => {
    const rows = build([1, 2, 3, 4, 5, 6, 7].map(post), true, [[{}]], false, 'grid');
    expect(rows[0]).toBe(HEADER_ROW);
    expect(rows.slice(1).map((row: any) => [row.__synthetic, row.__gridItems.map((p: any) => p.tokenId)])).toEqual([
      ['gridrow', [1, 2, 3]],
      ['gridrow', [4, 5, 6]],
      ['gridrow', [7]],
    ]);
  });

  it('puts the header first and the suggested accounts after the fifth post, once', () => {
    const rows = build([0, 1, 2, 3, 4, 5, 6].map(post));
    expect([...rows].map((r: any) => r.__listKey)).toEqual([
      '__feed-header', 'k0', 'k1', 'k2', 'k3', 'k4', '__suggested-accounts', 'k5', 'k6',
    ]);
  });

  // The shorts rail is a row of its own too, so a recycled post cell never
  // grows a carousel it did not have. Home 'all' tab only.
  it('skips the opening rail and keeps the scheduled sixth-post row', () => {
    expect([...build([0, 1, 2, 3, 4, 5].map(post), true, [[{}], [{}]])].map((r: any) => r.__listKey)).toEqual([
      '__feed-header', 'k0', 'k1', 'k2', 'k3', 'k4', '__suggested-accounts', 'k5', '__shorts-0-0',
    ]);
    expect([...build([0, 1, 2].map(post))].some((r: any) => r.__synthetic === 'shorts')).toBe(false);
    expect([...build([0, 1, 2, 3, 4, 5].map(post), true, [])].some((r: any) => r.__synthetic === 'shorts')).toBe(false);
  });

  // The rail arrives after the posts. Its rows are there from the first frame
  // as empty tiles, so the posts under them are never pushed down.
  it('holds the shorts rows while the rail is on its way', () => {
    expect([...build([0, 1, 2, 3, 4, 5].map(post), true, [], true)].map((r: any) => r.__listKey)).toEqual([
      '__feed-header', 'k0', 'k1', 'k2', 'k3', 'k4', '__suggested-accounts', 'k5', '__shorts-seat-0',
    ]);
    expect([...build([0, 1, 2, 3, 4, 5].map(post), true, [[{}]], true)].map((r: any) => r.__listKey)).toEqual([
      '__feed-header', 'k0', 'k1', 'k2', 'k3', 'k4', '__suggested-accounts', 'k5', '__shorts-0-0',
    ]);
    expect([...build([0, 1, 2].map(post), false, [], true)].some((r: any) => r.__synthetic === 'shorts')).toBe(false);
    const renderItem = slice(feed, '  const renderItem = useCallback<ListRenderItem<FeedRow>>(', '  // One fixed-height slot');
    expect(renderItem).toContain('if (item.__synthetic === "shorts" && !shortsBatches[item.__shortsIndex ?? 0]?.length) return <ShortsRailSeat />;');
  });

  it('adds no suggested row before the fifth post and no rows at all to an empty feed', () => {
    expect([...build([0, 1].map(post))].map((r: any) => r.__listKey)).toEqual(['__feed-header', 'k0', 'k1']);
    const empty: unknown[] = [];
    expect(build(empty)).toBe(empty);
    // The empty list still gets the header spacer, from ListHeaderComponent,
    // unless the list is still waiting for its first layout (NO_ROWS).
    expect(feed).toContain('const listHeader = unshown || rows.length > 0 ? null : headerBlock;');
    expect(feed).toContain('const unshown = rows === NO_ROWS;');
  });

  it('renders the synthetic rows by type, not by index', () => {
    const renderItem = slice(feed, '  const renderItem = useCallback<ListRenderItem<FeedRow>>(', '  // One fixed-height slot');
    expect(renderItem).toContain('if (item.__synthetic === "header") return headerBlock;');
    expect(renderItem).toContain('if (item.__synthetic === "suggested") return <SuggestedAccountsSection />;');
    expect(renderItem).toContain('if (item.__synthetic === "shorts") return <ShortsCarousel');
    expect(renderItem).toContain('items={shortsBatches[item.__shortsIndex ?? 0] ?? []}');
    expect(renderItem).not.toMatch(/\bindex\b/);
  });
});

describe('home feed on FlashList: visibility', () => {
  const isVideoItem = (item: any) => item.postType === 'video' || item.postType === 'short';
  const isLiveItem = (item: any) => item.postType === 'live';

  function handler(zeroHeight: number[] = []) {
    const trackers = new Map<string, { onVisibilityChange: jest.Mock; cleanup: jest.Mock }>();
    const activeTrackers = new Map<string, unknown>();
    const ctx = {
      useRef: (current: unknown) => ({ current }),
      // A card that renders nothing leaves its row 0px tall.
      listRef: {
        current: { getLayout: (index: number) => ({ y: index * 100, height: zeroHeight.includes(index) ? 0 : 100 }) },
      },
      activeRef: { current: true },
      visibleKeysRef: { current: new Set<string>() },
      visibleCountIdsRef: { current: [] as number[] },
      feedRowId: (row: any) => row?.tokenId ?? row?.id ?? row?.stream?.tokenId,
      visibleTokensRef: { current: new Map() },
      viewTrackersRef: { current: activeTrackers },
      visibilityStore: { update: jest.fn() },
      isVideoItem,
      isLiveItem,
      getViewTracker: (id: unknown) => {
        const key = String(id);
        if (!activeTrackers.has(key)) trackers.set(key, { onVisibilityChange: jest.fn(), cleanup: jest.fn() });
        activeTrackers.set(key, trackers.get(key));
        return trackers.get(key)!;
      },
    };
    const onViewable = run(
      slice(feed, '  const onViewableItemsChanged = useRef(', '  useScrollToTop(') + '\nonViewableItemsChanged',
      ctx,
    );
    const tick = (...rows: Array<[number, any]>) =>
      onViewable({ viewableItems: rows.map(([index, item]) => ({ index, item, isViewable: true })), changed: [] });
    return { ctx, trackers, tick };
  }

  const head = { __listKey: '__feed-header', __synthetic: 'header' };
  const suggested = { __listKey: '__suggested-accounts', __synthetic: 'suggested' };
  const video = (n: number) => ({ tokenId: n, postType: 'video', __listKey: `v${n}` });
  const live = (n: number) => ({ tokenId: n, postType: 'live', __listKey: `l${n}` });
  const image = (n: number) => ({ tokenId: n, postType: 'feed-images', __listKey: `i${n}` });

  it('never counts the header or suggested rows as posts', () => {
    const { ctx, tick } = handler();
    tick([0, head], [1, image(1)], [2, suggested], [3, video(2)]);
    expect(ctx.visibilityStore.update).toHaveBeenLastCalledWith(new Set(['i1', 'v2']), 'v2');
    expect(ctx.visibleCountIdsRef.current).toEqual([1, 2]);
  });

  it('updates grid row visibility without giving a tile autoplay or counting a row as a post', () => {
    const { ctx, trackers, tick } = handler();
    tick([1, { __synthetic: 'gridrow', __listKey: 'group-1' }]);
    expect(ctx.visibilityStore.update).toHaveBeenLastCalledWith(new Set(['group-1']), null);
    expect(trackers.size).toBe(0);
    tick();
    expect(ctx.visibilityStore.update).toHaveBeenLastCalledWith(new Set(), null);
  });

  it('hands autoplay to a live row ahead of a video above it', () => {
    const { ctx, tick } = handler();
    tick([1, video(1)], [2, image(2)], [3, live(3)]);
    expect(ctx.visibilityStore.update).toHaveBeenLastCalledWith(new Set(['v1', 'i2', 'l3']), 'l3');
  });

  it('measures each post once and chooses the top live even in an unordered tick', () => {
    const { ctx, tick } = handler();
    const layout = jest.spyOn(ctx.listRef.current, 'getLayout');
    tick([9, live(9)], [4, video(4)], [7, live(7)], [2, video(2)]);
    expect(layout).toHaveBeenCalledTimes(4);
    expect(ctx.visibilityStore.update.mock.calls[0][1]).toBe('l7');
    tick([4, video(4)], [2, video(2)]);
    expect(ctx.visibilityStore.update.mock.calls[1][1]).toBe('v2');
  });

  it('releases trackers as posts leave and counts a return visit', () => {
    const { ctx, trackers, tick } = handler();
    tick([1, image(1)]);
    const original = trackers.get('1')!;
    for (let i = 2; i <= 100; i++) tick([i, image(i)]);
    expect(original.cleanup).toHaveBeenCalledTimes(1);
    expect(ctx.viewTrackersRef.current.size).toBe(1);
    tick([1, image(1)]);
    expect(trackers.get('1')).not.toBe(original);
    expect(trackers.get('1')!.onVisibilityChange).toHaveBeenCalledWith(0.6);
  });

  it('rebuilds from the full visible set, since FlashList diffs by index', () => {
    const { ctx, tick } = handler();
    tick([1, video(1)], [2, image(2)]);
    // Same indices, different posts (a prepend or a new page), and no `changed`.
    tick([1, video(9)], [2, image(2)]);
    expect(ctx.visibilityStore.update).toHaveBeenLastCalledWith(new Set(['v9', 'i2']), 'v9');
    expect(ctx.visibleKeysRef.current).toEqual(new Set(['v9', 'i2']));
    expect(ctx.visibleCountIdsRef.current).toEqual([9, 2]);
  });

  it('reports each post to its view tracker once on arrival and once on leaving', () => {
    const { trackers, tick } = handler();
    tick([1, image(1)], [2, video(2)]);
    tick([1, image(1)], [2, video(2)]); // a recompute of the same set
    tick([1, image(3)]);
    expect(trackers.get('1')!.onVisibilityChange.mock.calls).toEqual([[0.6], [0]]);
    expect(trackers.get('3')!.onVisibilityChange.mock.calls).toEqual([[0.6]]);
    // Videos count their own views through playback.
    expect(trackers.has('2')).toBe(false);
  });

  it('passes over a row that renders nothing, which FlashList counts as viewable', () => {
    // A post deleted in place, or a pay-per-view video the App Store build
    // does not show, sits above a real video. FlashList reports the 0px row
    // as fully viewable; FlatList never did.
    const { ctx, trackers, tick } = handler([1, 3]);
    tick([1, video(1)], [2, video(2)], [3, image(3)], [4, image(4)]);
    expect(ctx.visibilityStore.update).toHaveBeenLastCalledWith(new Set(['v2', 'i4']), 'v2');
    expect(ctx.visibleCountIdsRef.current).toEqual([2, 4]);
    expect(trackers.has('3')).toBe(false);
    expect(trackers.get('4')!.onVisibilityChange.mock.calls).toEqual([[0.6]]);
  });

  it('does not let a hidden live row take the slot either', () => {
    const { ctx, tick } = handler([1]);
    tick([1, live(1)], [2, video(2)]);
    expect(ctx.visibilityStore.update).toHaveBeenLastCalledWith(new Set(['v2']), 'v2');
  });

  it('does nothing while the page is hidden', () => {
    const { ctx, trackers, tick } = handler();
    ctx.activeRef.current = false;
    tick([1, image(1)]);
    expect(ctx.visibilityStore.update).not.toHaveBeenCalled();
    expect(trackers.size).toBe(0);
  });

  it('asks for a full tick when shown, when the rows change and after sign-in', () => {
    expect(feed).toMatch(
      /useEffect\(\(\) => \{\s*if \(!active\) return;[\s\S]*?listRef\.current\?\.recomputeViewableItems\(\);[\s\S]*?\}, \[active, adRows, onViewableItemsChanged\]\);/,
    );
    const signIn = slice(feed, 'viewTrackersRef.current.forEach((tracker) => tracker.cleanup());', '}, [isSignedIn]);');
    expect(signIn).toContain('visibleTokensRef.current = new Map();');
    expect(signIn).toContain('recomputeViewableItems()');
    // recordInteraction fires once per list lifetime under FlashList.
    expect(feed).not.toContain('recordInteraction');
  });
});

describe('home feed on FlashList: list props', () => {
  // The props only; the comments between them name the FlatList props on purpose.
  const list = slice(feed, '<AnimatedFlashList', '/>').replace(/\/\/.*$/gm, '');

  it('wires the list the way the plan and the phone checks expect', () => {
    for (const prop of [
      'ref={listRef}',
      'data={rows}',
      'keyExtractor={feedRowKey}',
      'getItemType={feedRowType}',
      'renderItem={renderItem}',
      'maintainVisibleContentPosition={MAINTAIN_POSITION}',
      'onContentSizeChange={handleContentSizeChange}',
      'drawDistance={drawDistance}',
      'maxItemsInRecyclePool={MAX_POOLED_CELLS}',
      'onEndReached={endReached ? undefined : loadMore}',
      'onEndReachedThreshold={FEED_PAGE_LEAD}',
      'onScroll={scrollHandler ?? handleScroll}',
      'onScrollBeginDrag={handleScrollBeginDrag}',
      'onScrollEndDrag={handleScrollEndDrag}',
      'onMomentumScrollBegin={handleMomentumScrollBegin}',
      'onMomentumScrollEnd={handleMomentumScrollEnd}',
      'viewabilityConfig={viewabilityConfig}',
      'onViewableItemsChanged={onViewableItemsChanged}',
      'refreshControl={refreshControl}',
      'ListFooterComponent={listFooter}',
      'ListHeaderComponent={listHeader}',
      'ListEmptyComponent={listEmpty}',
    ]) {
      expect(list).toContain(prop);
    }
    expect(feed).toContain('const MAINTAIN_POSITION = { autoscrollToTopThreshold: 100 } as const;');
  });

  it('passes no FlatList-only or layout-overriding props', () => {
    expect(list).not.toMatch(
      /renderScrollComponent|estimatedItemSize|overrideItemLayout|masonry|initialNumToRender|maxToRenderPerBatch|windowSize=|removeClippedSubviews|updateCellsBatchingPeriod/,
    );
  });

  it('hands the list no fresh object or element on a render', () => {
    // Any new prop re-renders the list, and FlashList then re-measures every
    // mounted cell.
    expect(list).not.toMatch(/=\{\{|=\{</);
    expect(list).not.toMatch(/=\{\(|=>\s/);
  });

  it('scrolls to the top on a tab press', () => {
    expect(feed).toContain('useScrollToTop(listRef as any);');
    const tabPress = slice(feed, 'navigation.addListener("tabPress"', 'return unsubscribe;');
    expect(tabPress).toContain('listRef.current?.scrollToOffset({ offset: 0, animated: true });');
  });

  it('keeps the collapsing header handler stable across renders', () => {
    // Without deps Reanimated rebuilds the handler every render; each rebuild
    // is a new onScroll for every feed list and defeats memo(InfiniteVideoFeed).
    expect(header).toMatch(
      /useAnimatedScrollHandler\(\s*\{\s*onScroll: \(event\) => \{[\s\S]*?driveWorklet\(event\.contentOffset\.y\);\s*\},\s*\},\s*\[\],\s*\);/,
    );
  });

  it('translates the empty state', () => {
    expect(feed).toContain('message={followingOnly ? t("feed.followingEmpty") : narrowed ? t("feed.noFilterMatches") : t("feed.noPostsYet")}');
    expect(feed).toContain('clearLabel={t("feed.clearFilters")}');
    expect(feed).not.toContain('No content matches your filters');
    expect(feed).not.toContain('No posts from people you follow yet');
    expect(en.feed.noFilterMatches).toBe('No content matches your filters');
    expect(en.feed.followingEmpty).toBe('No posts from people you follow yet');
    expect(en.feed.clearFilters).toBe('Clear filters');
  });
});

describe('home feed on FlashList: pages off screen', () => {
  // Hidden pager pages are display:none, where FlashList measures every row
  // as 0x0, stacks them all at y=0 and mounts the whole page.
  const { NO_ROWS, rowsForList } = moduleScope();
  const live = [{ __listKey: 'now' }];
  const earlier = [{ __listKey: 'then' }];

  it('gives the page on screen its live rows', () => {
    expect(rowsForList(NO_ROWS, live, true, false)).toBe(live);
    expect(rowsForList(earlier, live, true, false)).toBe(live);
  });

  it('gives a list mounted off screen no rows until it has been laid out', () => {
    expect(rowsForList(NO_ROWS, live, false, false)).toBe(NO_ROWS);
    // A swipe reveals it before it becomes the active page.
    expect(rowsForList(NO_ROWS, live, false, true)).toBe(live);
  });

  it('keeps what a page had when it left the screen', () => {
    expect(rowsForList(earlier, live, false, true)).toBe(earlier);
  });

  it('hands the rows back when a page leaves before they were drawn', () => {
    // A link to Shorts opens Home on its first tab for a moment.
    expect(rowsForList(earlier, live, false, false)).toBe(NO_ROWS);
    expect(feed).toContain('if (wasActiveRef.current && !active && !painted) laidOutRef.current = false;');
    expect(feed).toContain('useEffect(() => { if (unshown) setPainted(false); }, [unshown]);');
  });

  it('wires the gate to the list and resets it whenever the list unmounts', () => {
    expect(feed).toContain('const rows = rowsForList(listRowsRef.current, adRows, active, laidOutRef.current);');
    expect(feed).toContain('listRowsRef.current = rows;');
    // Its own view, so a list mounted off screen reports its first layout.
    expect(feed).toContain(
      '<View key="feed-list" className="flex-1" style={drawing ? styles.undrawn : undefined} onTouchStart={handleTouchStart} onStartShouldSetResponderCapture={captureScrollStopTouch} onLayout={handleListLayout}>',
    );
    // Until then there is no list at all, and the placeholder stays until its first rows are drawn.
    expect(feed).toContain('{unshown ? null : (');
    expect(feed).toContain('const drawing = !waiting && (unshown || (!painted && rows.length > 0));');
    const laidOut = slice(feed, 'const handleListLayout = useCallback(', '}, [placeFrost]);');
    expect(laidOut).toContain('if (laidOutRef.current || e.nativeEvent.layout.height <= 0) return;');
    expect(laidOut).toContain('if (!activeRef.current) drawRows();');
    // listMounted mirrors the two early returns that replace the list.
    expect(feed).toContain('const listMounted = !holdForBoost && !emptyPending && (cappedItems.length > 0 || (!initialLoading && !failed));');
    expect(feed).toContain('const waiting = holdForBoost || emptyPending || (initialLoading && cappedItems.length === 0);');
    expect(feed).toContain('if (failed && cappedItems.length === 0) {');
    expect(feed).toMatch(
      /if \(listMounted\) return;\s*listRowsRef\.current = NO_ROWS;[\s\S]*?laidOutRef\.current = false;\s*setPainted\(false\);\s*\}, \[listMounted\]\);/,
    );
  });

  it('drops a deleted post from the rows at once', () => {
    // A card that only hides itself loses that once its cell is reused.
    expect(feed).toContain('const deletedVersion = useDeletedPostsVersion();');
    expect(feed).toContain('[tombstonesReady, deletedVersion, dislikedVersion],');
    expect(feed).toContain('[readPages, data?.pages]');
  });
});

describe('home feed on FlashList: holding the post under the reader', () => {
  const post = (n: number) => ({ tokenId: n, __listKey: `k${n}` });
  const boost = (n: number, booking: string) => ({ tokenId: n, __boosted: true, __listKey: `boost-${n}-${booking}` });

  function feedAt(offset: number) {
    const scope = moduleScope();
    const list = {
      offset,
      layouts: [] as Array<{ y: number; height: number }>,
      getLayout: (index: number) => list.layouts[index],
      getFirstItemOffset: () => 4,
      // The scroll event that follows lands before the next layout.
      scrollToOffset: jest.fn(({ offset: to }: { offset: number }) => {
        list.offset = to;
      }),
    };
    const ctx = {
      useCallback: (fn: unknown) => fn,
      listRef: { current: list },
      readOffset: () => list.offset,
      pendingBoostRevealRef: { current: false },
      prevYRef: { current: offset },
      listRowsRef: { current: scope.NO_ROWS },
      firstPostRef: { current: null },
      MAINTAIN_POSITION: { autoscrollToTopThreshold: 100 },
      HEADER_ROW: scope.HEADER_ROW,
      heldOffset: scope.heldOffset,
      firstPostIndex: scope.firstPostIndex,
      feedRowKey: scope.feedRowKey,
    };
    const onLayout = run(
      slice(feed, '  const handleContentSizeChange = useCallback(', '  }, [readOffset]);') +
        '  }, [readOffset]);\nhandleContentSizeChange',
      ctx,
    );
    // Rows and their heights, stacked from y=0 as FlashList lays them out.
    const layOut = (rows: unknown[], ...heights: number[]) => {
      ctx.listRowsRef.current = rows as any;
      let y = 0;
      list.layouts = heights.map((height) => {
        const at = { y, height };
        y += height;
        return at;
      });
      onLayout();
    };
    return { list, ctx, layOut, H: scope.HEADER_ROW };
  }

  it('holds it when a boost lands while the header row is still on screen', () => {
    // Header row 220 tall (two live stages), reader 150 down: past the top,
    // header still showing, so FlashList holds the header and not the post.
    const { list, layOut, H } = feedAt(150);
    layOut([H, post(1), post(2)], 220, 400, 400);
    expect(list.scrollToOffset).not.toHaveBeenCalled();
    layOut([H, boost(9, 'a'), post(1), post(2)], 220, 500, 400, 400);
    expect(list.scrollToOffset.mock.calls).toEqual([[{ offset: 650, animated: false }]]);
    // Nothing has moved since, so nothing more happens.
    layOut([H, boost(9, 'a'), post(1), post(2)], 220, 500, 400, 400);
    expect(list.scrollToOffset).toHaveBeenCalledTimes(1);
  });

  it('holds it when the boost rotates to a shorter one', () => {
    const { list, layOut, H } = feedAt(150);
    layOut([H, boost(9, 'a'), post(1)], 220, 500, 400);
    layOut([H, boost(8, 'b'), post(1)], 220, 450, 400);
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 100, animated: false });
  });

  it('holds it when the live stages bar grows or shrinks', () => {
    const { list, layOut, H } = feedAt(110);
    layOut([H, post(1), post(2)], 120, 400, 400);
    layOut([H, post(1), post(2)], 170, 400, 400);
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 160, animated: false });
    layOut([H, post(1), post(2)], 120, 400, 400);
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 110, animated: false });
  });

  it('holds it when posts are added above it', () => {
    // A refresh after an upload, with the reader in the header band.
    const { list, layOut, H } = feedAt(150);
    layOut([H, post(1)], 220, 400);
    layOut([H, post(5), post(1)], 220, 300, 400);
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 450, animated: false });
  });

  it('shows a new boost to a reader at the top instead of holding', () => {
    const { list, ctx, layOut, H } = feedAt(60);
    layOut([H, post(1)], 220, 400);
    ctx.pendingBoostRevealRef.current = true;
    layOut([H, boost(9, 'a'), post(1)], 220, 500, 400);
    expect(list.scrollToOffset.mock.calls).toEqual([[{ offset: 0, animated: false }]]);
    expect(ctx.pendingBoostRevealRef.current).toBe(false);
  });

  it('leaves it to FlashList once the header row is off screen', () => {
    const { list, layOut, H } = feedAt(300);
    layOut([H, post(1), post(2)], 220, 400, 400);
    layOut([H, boost(9, 'a'), post(1), post(2)], 220, 500, 400, 400);
    expect(list.scrollToOffset).not.toHaveBeenCalled();
  });

  it('does nothing for a page landing below or a list with no rows', () => {
    const { list, layOut, H, ctx } = feedAt(150);
    layOut([H, post(1)], 220, 400);
    layOut([H, post(1), post(2), post(3)], 220, 400, 400, 400);
    layOut([]);
    layOut([H, post(1)], 220, 400);
    expect(list.scrollToOffset).not.toHaveBeenCalled();
    expect(ctx.firstPostRef.current).toEqual({ key: 'post-1', y: 220, headerBottom: 224 });
  });

  it('checks again a frame after a new boost, for one that leaves the height unchanged', () => {
    const effect = slice(feed, 'revealedBoostRef.current = String(boostedTokenId);', '}, [boostedPost, boostedTokenId');
    expect(effect).toContain(
      'if (readOffset() <= MAINTAIN_POSITION.autoscrollToTopThreshold) pendingBoostRevealRef.current = true;',
    );
    expect(effect).toContain('requestAnimationFrame(() => handleContentSizeChange())');
  });

  it('only moves the reader for a real shift, and never above the top', () => {
    const { heldOffset } = moduleScope();
    expect(heldOffset(150, 224, 0.4)).toBeNull();
    expect(heldOffset(100, 224, 500)).toBeNull();
    expect(heldOffset(224, 224, 500)).toBeNull();
    expect(heldOffset(120, 224, -300)).toBe(0);
  });
});
