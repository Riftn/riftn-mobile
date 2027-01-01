/**
 * Feed search: tapping the lit tab in the feed pill turns the pill into a
 * search for that feed (Home, Shorts, Images, Videos, Text, Music). Same behaviour as web's
 * lib/feed-search. Results use the feed's own filters, so the params are the
 * tab's feed params plus the words.
 */
import type { UnifiedFeedParams } from '../services/feed.unified.service';

export type FeedSearchTab = 'home' | 'shorts' | 'images' | 'videos' | 'text' | 'music';

// Shared by the pager, its tab strip and the search picker. Keep stable
// references so the pager does not restart gestures on an unrelated render.
// Shorts already holds wide videos, so Immersive shows a Videos tab only
// while Shorts is switched off.
const standard = ['all', 'short', 'feed-images', 'feed-simple', 'feed-audio', 'live'] as const;
const immersive = ['all', 'short', 'feed-images', 'feed-audio', 'live', 'feed-simple'] as const;
const immersiveWithoutShorts = ['all', 'feed-images', 'video', 'feed-audio', 'live', 'feed-simple'] as const;
export type HomeFeedKey = typeof immersive[number] | 'video';
const standardWithoutShorts = standard.filter(key => key !== 'short');

export function homeFeedOrder(isImmersive: boolean, shorts: boolean): readonly HomeFeedKey[] {
  if (isImmersive) return shorts ? immersive : immersiveWithoutShorts;
  return shorts ? standard : standardWithoutShorts;
}

/** Pager tab key -> search tab. Live keeps its old re-tap. */
const TAB_BY_KEY: Record<string, FeedSearchTab> = {
  all: 'home',
  short: 'shorts',
  'feed-images': 'images',
  video: 'videos',
  'feed-simple': 'text',
  'feed-audio': 'music',
};

export function feedSearchTabFor(key: string | undefined | null): FeedSearchTab | null {
  return (key && TAB_BY_KEY[key]) || null;
}

const POST_TYPE: Record<Exclude<FeedSearchTab, 'home'>, UnifiedFeedParams['postType']> = {
  shorts: 'short',
  images: 'feed-images',
  videos: 'video',
  text: 'feed-simple',
  music: 'feed-audio',
};

/**
 * /api/feed params for a search in `tab`. `base` is the params the feed itself
 * is using (sort, date, content access, category; Home's post type), so the
 * results follow the same filters. Random's shuffle seed is dropped: search
 * results should not reshuffle under the finger.
 */
export function feedSearchParams(
  tab: FeedSearchTab,
  base: Record<string, unknown>,
  query: string,
): UnifiedFeedParams {
  const { shuffleSeed: _seed, page: _page, limit: _limit, ...rest } = base as UnifiedFeedParams & Record<string, unknown>;
  return {
    ...(rest as UnifiedFeedParams),
    postType: tab === 'home' ? (rest.postType as UnifiedFeedParams['postType']) : POST_TYPE[tab],
    search: query,
    status: 'all',
  };
}
