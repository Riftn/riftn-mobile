import { profileSearchRows } from '../libs/profile-search';
import { getAppPrefs } from "../hooks/useAppPrefs";
import { isShortsPhoto, interleaveShorts } from "../libs/shortsPhotos";
import { apiClient } from "../libs";

/** One type, or a comma list of them (the named Home filters). */
export type FeedPostType = "video" | "feed-images" | "feed-simple" | "feed-audio" | "live" | "short" | "all" | "article" | `${string},${string}`;
/** `custom` with `minter` is the creator's own order of their posts (newest first when they have none). */
export type FeedSortBy = "score" | "likes" | "views" | "createdAt" | "tips" | "comments" | "random" | "custom";
export type FeedSortOrder = "asc" | "desc";
export type FeedRange = "day" | "week" | "month" | "year";
export type FeedStatus = "minted" | "signed" | "all";
export type FeedEarned = "tips" | "ppv";

export interface UnifiedFeedParams {
  // Pagination
  page?: number;
  limit?: number;
  
  // Sorting
  sortBy?: FeedSortBy;
  sortOrder?: FeedSortOrder;
  
  // Filters
  postType?: FeedPostType;
  category?: string;
  status?: FeedStatus;
  
  // Monetization filters
  isPPV?: boolean;
  isLocked?: boolean;
  hasBounty?: boolean;
  hasPlans?: boolean;
  
  // Time range
  range?: FeedRange;
  from?: string; // ISO 8601
  to?: string;   // ISO 8601
  
  followingOnly?: boolean;

  /** Trending's PPV / Tips tabs: rank by what posts earned, only posts that earned something. */
  earned?: FeedEarned;

  // User filters
  minter?: string;  // Creator address
  owner?: string;   // Current owner address
  
  // Search
  search?: string;
}

export interface StreamInfo {
  isAddBounty?: boolean;
  addBountyAmount?: number;
  addBountyTokenSymbol?: string;
  isPayPerView?: boolean;
  payPerViewAmount?: number;
  payPerViewTokenSymbol?: string;
  isLockContent?: boolean;
  lockContentAmount?: number;
  lockContentTokenSymbol?: string;
  isLive?: boolean;
}

export interface MinterUser {
  address?: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  followers?: number;
  followings?: number;
  sentTips?: number;
  receivedTips?: number;
  badgeBalance?: number;
  hideBadgeAndBalance?: boolean;
  createdAt?: string;
  /** Only the public keys the API sends (aiScraping, postBg, postBgColors, postBgImage). */
  customs?: Record<string, unknown>;
}

export interface PlanDetail {
  id: number;
  title: string;
  price: number;
  alreadySubscribed?: boolean;
}

export interface UnifiedFeedItem {
  // Core identifiers
  tokenId?: number | string;
  id?: string;
  
  // Content
  contentRating?: string;
  name?: string;
  title?: string;
  description?: string;
  articleBody?: string;
  articleImageUrl?: string;
  socialImageUrl?: string;
  imageUrl?: string;
  imageUrls?: string[]; // For multi-image posts
  /** Alt text, one per piece of media in display order (photos by position, a video first). */
  mediaDescriptions?: string[];
  /** 'comic' shows the photos as collector cards. */
  layout?: "comic";
  /** Comic captions, one per page in display order. */
  mediaCaptions?: string[];
  /** The comic's border preset; absent is the theme foil. */
  comicBorder?: string;
  /** Content warning: the post opens collapsed behind this one line. */
  spoilerText?: string;
  /** The poster closed the price card for the $TICKER / address in the caption. */
  hideAssetCards?: boolean;
  /** Links whose preview card the poster closed, so no surface draws one. */
  hiddenLinkPreviews?: string[];
  desoArchive?: import('../libs/deso-archive').DesoArchiveSource;
  /** Who may quote it; absent means anyone. */
  quotePolicy?: "public" | "followers" | "nobody";
  /** Creative Commons license id (libs/post-license); absent means all rights reserved. */
  license?: string;
  /** The file the post hands out, free or for tokens. */
  postFile?: import("./post-files.service").PostFile | null;
  /** People who saved its photo, each once. Shown next to the views once anyone has. */
  downloads?: number;
  /** A quote whose quoted author took their post back out of it. */
  quoteRevoked?: boolean;
  /** Who may reply; absent means anyone. */
  replyPolicy?: "public" | "followers" | "following" | "mentioned";
  /** Who may see it; absent means everyone. */
  visibility?: "public" | "followers" | "direct";
  /** A direct post only its author can read. */
  justMe?: boolean;
  /** A direct post for people on the author's lists. */
  toLists?: boolean;
  thumbnailUrl?: string;
  videoUrl?: string;
  /** Adaptive HLS master playlist, a bucket key like videoUrl. Only on public
   *  posts with a rendition ready; play it through getPlaybackUrl. */
  hlsUrl?: string;
  previewUrl?: string;
  ppvPreview?: { ready?: boolean };
  /**
   * Seek-preview sprite sheet: `url` is a bucket key, `private` marks a paid
   * post's sheet. Read it through libs/storyboard.
   */
  storyboard?: {
    url: string;
    spriteWidth: number;
    spriteHeight: number;
    spriteCount: number;
    spriteDuration: number;
    columns: number;
    private?: boolean;
  };
  /** Upload dimensions include display rotation from v3. Read through libs/video-aspect. */
  videoInfo?: { w?: number; h?: number; v?: number };
  
  // Type & Status
  postType: "video" | "feed-images" | "feed-simple" | "audio" | "feed-audio" | "live" | "short";
  status?: string;
  /** Async video processing state, written optimistically at post-creation
   *  time and updated once the transcode job finishes. Absent on posts from
   *  before this field existed — treat that the same as 'done'. */
  transcodingStatus?: "pending" | "on" | "done" | "failed";
  category?: string[];
  
  // Metrics
  /** Signed-in viewers only. Read totalViews for anything shown to a viewer. */
  views?: number;
  /**
   * Every viewer, signed in or not — the count the cards render. The API folds
   * the signed-out half in, so this is read as-is and never summed on the
   * client. Go through resolveViewCount rather than reading either field.
   */
  totalViews?: number;
  likes?: number;
  /** DHB tipped to the post, its running total. */
  totalTips?: number;
  /** How many people unlocked the PPV post. */
  ppvBuyerCount?: number;
  /** What PPV unlocks paid, sent only with `earned=ppv`. */
  ppvEarnings?: number;
  dislikes?: number;
  commentCount?: number;
  videoDuration?: number;
  
  // Audio-specific
  audioUrl?: string;
  media_url?: string;
  audioDuration?: number;
  listens?: number;
  
  // Creator info
  minter?: string;
  owner?: string;
  minterUsername?: string;
  minterDisplayName?: string;
  minterAvatarUrl?: string;
  minterAboutMe?: string;
  minterFollowers?: number;
  minterFollowings?: number;
  minterStaked?: number;
  minterUser?: MinterUser;
  /** A text post's own backdrop ("id|colours|key"), libs/postBackgrounds postBgFromStored. */
  postBg?: string;
  
  // Monetization
  streamInfo?: StreamInfo;
  plansDetails?: PlanDetail[];
  
  // User interaction state (when address provided)
  isLiked?: boolean;
  isDisliked?: boolean;
  isSaved?: boolean;
  isOwner?: boolean;
  isUnlocked?: boolean;
  
  // Repost & Quote fields
  reposts?: number;
  quotes?: number;
  isReposted?: boolean;
  isQuotePost?: boolean;
  quotedTokenId?: number | null;
  quotedPost?: any;
  
  // Timestamps
  createdAt?: string;
  updatedAt?: string;

  // Moderation
  /** 'pending' means enough badge-weighted scam/fraud reports landed to
   *  border the link, ahead of any moderator review. Read directly —
   *  there's no per-item mapping step in getUnifiedFeed to pre-derive a
   *  boolean from it, same as isHidden. */
  communityAlertStatus?: "none" | "pending" | "resolved" | string;

  // Allow additional fields
  [key: string]: any;
}

export interface FeedPagination {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
  hasMore: boolean;
}

export interface UnifiedFeedResponse {
  status: boolean;
  result: UnifiedFeedItem[];
  visibleResult?: UnifiedFeedItem[];
  pagination: FeedPagination;
}

function removeUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  (Object.entries(obj) as [keyof T, any][]).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      (out as any)[k] = v;
    }
  });
  return out;
}

function objectToQueryString(obj?: Record<string, any>): string {
  if (!obj) return "";
  const entries = Object.entries(obj);
  if (!entries.length) return "";
  const query = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  return `?${query}`;
}

/**
 * Fetch unified feed with mixed content types
 * 
 * @example
 * // Get most liked content
 * const feed = await getUnifiedFeed({ sortBy: 'likes' });
 * 
 * // Get newest videos only
 * const videos = await getUnifiedFeed({ postType: 'video', sortBy: 'createdAt' });
 * 
 * // Get feed with user context (uses auth token automatically)
 * const myFeed = await getUnifiedFeed();
 */
function feedQuery(params?: UnifiedFeedParams, signal = false, visibleTokenIds: readonly number[] = []): string {
  const visible = [...new Set(visibleTokenIds)].filter(id => Number.isSafeInteger(id) && id > 0).slice(0, 20);
  const queryParams = removeUndefined({
    signal: signal ? true : undefined,
    visibleTokenIds: signal && visible.length ? visible.join(',') : undefined,
    page: params?.page ?? 1,
    limit: params?.limit ?? 20,
    sortBy: params?.sortBy,
    sortOrder: params?.sortOrder,
    postType: params?.postType,
    category: params?.category,
    status: params?.status,
    isPPV: params?.isPPV,
    isLocked: params?.isLocked,
    hasBounty: params?.hasBounty,
    hasPlans: params?.hasPlans,
    range: params?.range,
    from: params?.from,
    to: params?.to,
    minter: params?.minter,
    owner: params?.owner,
    search: params?.search,
    followingOnly: params?.followingOnly,
    earned: params?.earned,
  });

  return objectToQueryString(queryParams);
}

/** Non-rendering poll; older servers may return a full compatible response. */
export async function getUnifiedFeedSignal(params?: UnifiedFeedParams, visibleTokenIds: readonly number[] = []): Promise<Pick<UnifiedFeedResponse, 'status' | 'result' | 'visibleResult'>> {
  const res = await apiClient.get<Pick<UnifiedFeedResponse, 'status' | 'result' | 'visibleResult'>>(
    `/feed${feedQuery({ ...params, page: 1, limit: Math.min(params?.limit ?? 20, 20) }, true, visibleTokenIds)}`,
    { isAuthRequired: true },
  );
  return { status: res.status ?? true, result: res.result || [], visibleResult: res.visibleResult ?? [] };
}

export async function getUnifiedFeed(params?: UnifiedFeedParams, options: { sideRow?: boolean } = {}): Promise<UnifiedFeedResponse> {
  const url = `/feed${feedQuery(params)}`;

  try {
    const res = await apiClient.get<UnifiedFeedResponse>(url, {
      isAuthRequired: true,
      timeoutMs: 8000,
      ...options,
    });

    // Handle response
    if (res && typeof res === "object" && "result" in res) {
      return {
        status: res.status ?? true,
        result: params?.minter && params.search?.trim()
          ? profileSearchRows(res.result || [], params.minter)
          : res.result || [],
        pagination: res.pagination || {
          page: params?.page ?? 1,
          limit: params?.limit ?? 20,
          totalCount: res.result?.length || 0,
          totalPages: 1,
          hasMore: false,
        },
      };
    }

    // Fallback for unexpected response shape
    return {
      status: false,
      result: [],
      pagination: {
        page: 1,
        limit: 20,
        totalCount: 0,
        totalPages: 0,
        hasMore: false,
      },
    };
  } catch (error: any) {
    console.error("[UnifiedFeed] Error fetching feed:", error?.message || error);
    throw error;
  }
}

// Items without postType are treated as videos (legacy format)
export function isVideoItem(item: UnifiedFeedItem): boolean {
  return !item.postType || item.postType === "video";
}

export function isLiveItem(item: UnifiedFeedItem): boolean {
  return item.postType === "live";
}

export function isImagePostItem(item: UnifiedFeedItem): boolean {
  return item.postType === "feed-images";
}

export function isTextPostItem(item: UnifiedFeedItem): boolean {
  return item.postType === "feed-simple";
}

export function isAudioPostItem(item: UnifiedFeedItem): boolean {
  return item.postType === "feed-audio" || item.postType === "audio";
}

export function audioPostSource(item: UnifiedFeedItem): string | undefined {
  if (!isAudioPostItem(item)) return undefined;
  return item.audioUrl || item.videoUrl || item.media_url;
}

export function isFeedPostItem(item: UnifiedFeedItem): boolean {
  return item.postType === "feed-images" || item.postType === "feed-simple" || isAudioPostItem(item);
}

export function isShortItem(item: UnifiedFeedItem): boolean {
  return item.postType === "short";
}

/* ── Shorts-specific feed (GET /nft/feed/shorts) ── */

export interface ShortsFeedParams {
  page?: number;
  limit?: number;
  sortBy?: "random" | "createdAt" | "likes" | "views";
  sortOrder?: "asc" | "desc";
  shuffleSeed?: string;
  category?: string;
  minter?: string;
  followingOnly?: boolean;
}

export interface ShortsFeedResponse {
  status: boolean;
  result: UnifiedFeedItem[];
  pagination: FeedPagination;
  shuffleSeed?: string;
}

async function getShortVideos(
  params?: ShortsFeedParams,
): Promise<ShortsFeedResponse> {
  const queryParams = removeUndefined({
    page: params?.page ?? 1,
    limit: params?.limit ?? 20,
    sortBy: params?.sortBy,
    sortOrder: params?.sortOrder,
    shuffleSeed: params?.shuffleSeed,
    category: params?.category,
    minter: params?.minter,
    followingOnly: params?.followingOnly,
  });

  const query = objectToQueryString(queryParams);
  const url = `/feed/shorts${query}`;

  try {
    const res = await apiClient.get<ShortsFeedResponse>(url, {
      isAuthRequired: true,
    });

    if (res && typeof res === "object" && "result" in res) {
      return {
        status: res.status ?? true,
        result: res.result || [],
        pagination: res.pagination || {
          page: params?.page ?? 1,
          limit: params?.limit ?? 20,
          totalCount: res.result?.length || 0,
          totalPages: 1,
          hasMore: false,
        },
        shuffleSeed: (res as any).shuffleSeed,
      };
    }

    return {
      status: false,
      result: [],
      pagination: { page: 1, limit: 20, totalCount: 0, totalPages: 0, hasMore: false },
    };
  } catch (error: any) {
    console.error("[ShortsFeed] Error fetching shorts:", error?.message || error);
    throw error;
  }
}

export async function getShortsFeed(params?: ShortsFeedParams): Promise<ShortsFeedResponse> {
  // Settings > Content > "Photos with music in Shorts" off: videos only.
  if (getAppPrefs().shortsPhotos === false) return getShortVideos(params);
  const [videos, photos] = await Promise.all([
    getShortVideos(params),
    getUnifiedFeed({ page: params?.page, limit: params?.limit, postType: "feed-images",
      search: "soundtrack", sortBy: params?.sortBy === "random" ? "createdAt" : params?.sortBy,
      sortOrder: params?.sortOrder, category: params?.category, minter: params?.minter,
      followingOnly: params?.followingOnly, status: "all" }),
  ]);
  return { ...videos,
    result: interleaveShorts(videos.result, photos.result.filter(photo => isShortsPhoto(photo))),
    pagination: { ...videos.pagination,
      hasMore: videos.pagination.hasMore || photos.pagination.hasMore,
      totalCount: videos.pagination.totalCount + photos.pagination.totalCount,
      totalPages: Math.max(videos.pagination.totalPages, photos.pagination.totalPages),
    },
  };
}

export default {
  getUnifiedFeed,
  getShortsFeed,
  isVideoItem,
  isLiveItem,
  isImagePostItem,
  isTextPostItem,
  isAudioPostItem,
  isFeedPostItem,
  isShortItem,
};
