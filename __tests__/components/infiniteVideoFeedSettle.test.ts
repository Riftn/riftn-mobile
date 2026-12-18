import { readFileSync } from 'fs';
import { resolve } from 'path';

const feed = readFileSync(
  resolve(__dirname, '../../components/Home/InfiniteVideoFeed.tsx'),
  'utf8',
);

// The buffered live counts and the poll merge land from
// settleScroll(). Landing them the moment the finger lifts put every one of
// them into the first frame of a fling, which is why the feed only started
// stuttering once a second page existed. These pins keep the settle off the
// lift and on the actual stop.
describe('home feed scroll settle timing', () => {
  it('uses the same tested drag and momentum handoff as the grids', () => {
    expect(feed).toContain('begin: handleScrollBeginDrag');
    expect(feed).toContain('endDrag: handleScrollEndDrag');
    expect(feed).toContain('momentumBegin: handleMomentumScrollBegin');
    expect(feed).toContain('momentumEnd: handleMomentumScrollEnd');
    expect(feed).toContain('}, settleScroll, active && isFocused)');
    const settle = feed.slice(feed.indexOf('const settleScroll ='), feed.indexOf('begin: handleScrollBeginDrag'));
    expect(settle).toContain('flushLiveCounts()');
    expect(settle).toContain('mergeLiveCounts(queryClient, fetched)');
  });

  it('lands an appended page at once instead of holding it until the list stops', () => {
    // Held rows were only released on settle, so a continuous fling ran into
    // the loading footer at every page boundary.
    // listData is feedItems plus the header, shorts and suggested rows, rebuilt
    // the moment feedItems changes and from nothing scroll-related.
    expect(feed).toMatch(/const listData = useMemo<FeedRow\[\]>\([\s\S]*?\}, \[feedItems, afterFirstPost, showShortsCarousel, shortsBatches, shortsRotation\.generation, holdShortsSeats, viewMode, gridRows\]\);/);
    expect(feed).not.toMatch(/holdPendingRef|releaseAppendRef/);
    expect(feed).toMatch(/onEndReachedThreshold=\{2\}/);
  });
});

/**
 * The home feed picks the autoplay row itself rather than going through
 * useFeedCardVisibility, so the rule has to be pinned in both places or the
 * two lists disagree about which card plays.
 */
describe('home feed autoplay slot', () => {
  it('gives the slot to a live row ahead of any video row', () => {
    expect(feed).toContain('const autoplay = firstLive ?? firstVideo;');
    expect(feed).toContain('visibilityStore.update(next, autoplay?.item.__listKey ?? null);');
  });
});
