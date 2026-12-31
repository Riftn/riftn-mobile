import { profileSearchRows } from '../libs/profile-search';
import { apiClient } from '../libs/api.client';
import { queryClient } from '../config/queryClient';
import { rememberPeople } from '../libs/known-people';
import { signFollow } from '../libs/follow-graph';
import { noteUnfollow } from '../libs/non-follower-streak';
import { breakFollowRun, noteFollow } from '../libs/follow-all-streak';
import { User } from '../context/AuthContext';
import { getNFTs, GetNFTsResponse, SearchParams } from './nft.service';
import type { PostReaction } from '../libs/reactions';
import type { BadgeLock } from '../libs/misc';

// Generic API response wrapper type (adjust if project has a central type)
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  error?: string;
}

// Account info response - followers/followings are now just counts
interface AccountInfoResponse { result: User }
interface UsersSearchResponse { result: User[] }

/** User info returned in follow list */
export interface FollowListUser {
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  followers: number;
  followings: number;
  sentTips?: number;
  receivedTips?: number;
  createdAt?: string;
  isPrivate?: boolean;
  /** Staked balance and the tier they locked in: together they decide the badge. */
  badgeBalance?: number;
  badgeLock?: { tier: string; requirement: number } | null;
  hideBadgeAndBalance?: boolean;
  /** Viewer relationship, stamped by the API when the request is authenticated. */
  isFollowing?: boolean;
  followsYou?: boolean;
  /** Asked to follow this private account; kept on the phone, the API doesn't say. */
  isPending?: boolean;
}

/** Single item in follow list */
export interface FollowListItem {
  followedAt: string;
  user: FollowListUser;
  /** Their last post, on the inactive filter. Null when they never posted. */
  lastPostAt?: string | null;
}

/** Pagination info for follow list */
export interface FollowListPagination {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
  hasMore: boolean;
}

/** Response from follow_list endpoint */
export interface FollowListResponse {
  status: boolean;
  result: {
    items: FollowListItem[];
    pagination: FollowListPagination;
  };
}

/** Params for getting follow list */
export interface GetFollowListParams {
  address: string;
  /** `friends` = people who follow each other. */
  type: 'followers' | 'following' | 'friends';
  page?: number;
  limit?: number;
  search?: string;
  /** `joined` sorts by when the account joined Riftn. */
  sortBy?: 'createdAt' | 'username' | 'displayName' | 'joined';
  sortOrder?: 'asc' | 'desc';
  /** Own lists only: following who don't follow back, or followers you don't follow back. */
  filter?: 'notFollowingBack' | 'notFollowedBack' | 'inactive';
  /** Only these addresses (max 100), used to page a saved list's members. */
  only?: string[];
}

/** My Network tab counts. A list hidden from the viewer is null. */
export interface NetworkCounts {
  friends: number | null;
  following: number | null;
  followers: number | null;
  /** People you follow with no post for 90 days. Only on your own. */
  inactive?: number;
}

/** Post type for notification content */
export type NotificationPostType = 'video' | 'short' | 'feed-images' | 'feed-simple' | 'feed-audio';

/** Notification type categories */
export type NotificationType = 
  | 'like' 
  | 'comment' 
  | 'comment_reply' 
  | 'creator_comment_reply'
  | 'comment_like'
  | 'repost'
  | 'quote'
  | 'following' 
  | 'mention'
  | 'tip' 
  | 'subscription' 
  | 'ppv_purchase' 
  | 'bounty_available'
  | 'bounty_claimed'
  | 'video_milestone' 
  | 'livestream_start' 
  | 'signal_flare'
  | 'creator_post'
  | 'new_message'
  | 'video_removal'
  | 'account_warning'
  | 'system';

/** Notification category for filtering */
export type NotificationCategory = 'engagement' | 'social' | 'monetization' | 'content' | 'messages' | 'system';

/** The comment a notification row is about, as the list endpoint attaches it. */
export interface NotificationComment {
  id: number | string;
  tokenId?: number;
  address?: string;
  parentId?: number | null;
  content?: string;
  imageUrl?: string;
  gifUrl?: string;
  videoUrl?: string;
  audioUrl?: string;
  audioDuration?: number;
  likeCount?: number;
  dislikeCount?: number;
  replyCount?: number;
  isLiked?: boolean;
  isDisliked?: boolean;
  myReaction?: string | null;
  createdAt?: string;
}

/** Full notification item from backend */
export interface NotificationItem {
  _id: string;
  address: string;
  type: NotificationType;
  category: NotificationCategory;
  content: string;
  read: boolean;
  createdAt: string;
  updatedAt: string;
  // Actor info (who triggered the notification)
  actorAddress?: string;
  actorUsername?: string;
  actorAvatar?: string;
  actor?: {
    address?: string;
    username?: string;
    displayName?: string;
    avatarImageUrl?: string;
    followers?: number;
    followings?: number;
    createdAt?: string;
    isPrivate?: boolean;
    badgeBalance?: number;
    badgeLock?: { tier: string; requirement: number } | null;
    hideBadgeAndBalance?: boolean;
    isFollowing?: boolean;
    followsYou?: boolean;
    isFollowRequestPending?: boolean;
  };
  // Content info
  tokenId?: number;
  tokenTitle?: string;
  tokenThumbnail?: string;
  postType?: NotificationPostType;
  // Comment info
  commentId?: string;
  parentCommentId?: string;
  /**
   * The comment this row is about, whole (comment, reply, mention and
   * comment-like rows, while the comment stands). Notifications shows it in
   * full with Reply / Like / Tip.
   */
  comment?: NotificationComment;
  // Aggregation
  aggregatedCount?: number;
  latestActorNames?: string[];
  /**
   * Which reaction produced a `like` notification. Absent when the actors in an
   * aggregated row disagree (render it as a generic thumbs-up), and on rows
   * written before multi-reaction shipped.
   */
  reaction?: PostReaction;
  // Monetization fields
  amount?: number;
  currency?: string;
  bountyType?: 'viewer' | 'commentor';
  // Metadata with deep link and external URLs
  metadata?: {
    /** A tip on a Build request: which one. */
    requestId?: string;
    /** The comment under that request, on a tip to its writer. */
    requestCommentId?: string;
    /** like: one person's likes over a day, grouped into this row (newest first). */
    likedPosts?: Array<{ tokenId: number; thumbnail?: string; title?: string; postType?: string; quotedType?: string }>;
    kind?: string;
    ownerUsername?: string;
    game?: string;
    conversationId?: string;
    deepLink?: string;
    articleUrl?: string;
    streamId?: string;
    planId?: string;
    followId?: string;
    action?: string;
    quoteTokenId?: number;
    /** story_like / story_mention: the moment, and its public poster frame when it has one. */
    storyId?: string;
    storyPoster?: string;
    /** Where a mention was made: 'post', 'comment', 'live_chat' or 'public_chat'. */
    mentionContext?: string;
    roomId?: string;
    chatMessageId?: string;
    /** Badge lending: the tier that was lent, as it stood on the day. */
    tier?: string;
    /** Which end of that loan the reader was on. */
    role?: 'grantor' | 'grantee';
    /**
     * Why a loan ended — 'grantor'/'grantee' for a decision, 'slots'/'unbadged'
     * for one that lapsed when the grantor's balance fell. The copy differs:
     * nobody chose a lapse, so nobody should be blamed for it.
     */
    reason?: string;
    /** Set to `age_check` when the row is about the reader's own age check. */
    moderationType?: string;
  };
}

/** Query params for fetching notifications */
export interface GetNotificationsParams {
  cursor?: string;
  unreadOnly?: boolean;
  category?: NotificationCategory;
  /**
   * Exact types to return, e.g. ['like', 'comment_like']. Backs the per-type
   * tabs — `category` cannot, because likes and comments are both `engagement`.
   * The API ignores names it does not know, so an unrecognised list widens to
   * no filter rather than returning nothing.
   */
  types?: string[];
  page?: number;
  limit?: number;
  /** The notifications the reader's notification filters held back, instead of the main list. */
  filtered?: boolean;
}

interface NotificationsResponse { result: NotificationItem[] }

// Params accepted for user content queries
export interface UserContentSearchParams {
  /** Explicit ordering, for callers that need a direction the presets cannot express. */
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  q?: string;            // search text
  sort?: string;         // e.g. 'new', 'popular'
  type?: string;         // maps to sortMode for videos (e.g. 'trending')
  category?: string;     // category filter; 'All' is ignored
  range?: string | number; // time or other range filter
  page?: number;         // pagination page
  unit?: number;         // page size (defaults to 40)
  /** Monetisation lanes. Only ever sent as `true` — `false` would exclude free posts. */
  isPPV?: boolean;
  hasBounty?: boolean;
  isLocked?: boolean;
}

/**
 * Fetch a single account (by username or address)
 * Backend identifies the viewer from the auth token to return relationship info (isFollowing, followsYou).
 * @param usernameOrAddress - The username or wallet address to look up
 */
export async function getAccount(usernameOrAddress: string) {
  const url = `/account_info/${encodeURIComponent(usernameOrAddress)}`;
  try {
    return await apiClient.get<ApiResponse<AccountInfoResponse>>(url, { isAuthRequired: true });
  } catch (err) {
    // Public fallback only repairs rejected credentials. Replaying a rate
    // limit, server failure or exhausted transport doubles work and waiting.
    if ((err as { status?: number } | null)?.status !== 401) throw err;
    try {
      return await apiClient.get<ApiResponse<AccountInfoResponse>>(url, { isAuthRequired: false });
    } catch {
      throw err;
    }
  }
}

/** Account lookups are returned directly by the API or inside a legacy data envelope. */
export async function getAccountProfile(identifier: string): Promise<User | undefined> {
  const response: { result?: User; data?: AccountInfoResponse } = await getAccount(identifier);
  return response?.data?.result ?? response?.result ?? undefined;
}

export interface AccountSummary {
  address: string;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
  badgeBalance?: number | null;
  badgeLock?: BadgeLock | null;
  followerCountVisible?: boolean;
  isBanned?: boolean;
}

/** Resolve many notification actors with one lightweight API request. */
export async function getAccountSummaries(addresses: string[]): Promise<AccountSummary[]> {
  if (addresses.length === 0) return [];
  const unique = [...new Set(addresses.filter(Boolean).map((address) => address.toLowerCase()))];
  const batches: string[][] = [];
  for (let start = 0; start < unique.length; start += 100) {
    batches.push(unique.slice(start, start + 100));
  }
  const responses = await Promise.all(batches.map((batch) => apiClient.post<{ result: AccountSummary[] }>(
      "/account_info/batch",
      { addresses: batch },
      { isAuthRequired: false },
    )));
  const found = responses.flatMap((response) => response?.result || []);
  rememberPeople(found);
  return found;
}

/** Resolve @handles to accounts with the same batch endpoint. Unknown handles are skipped. */
export async function getAccountSummariesByUsernames(usernames: string[]): Promise<AccountSummary[]> {
  if (usernames.length === 0) return [];
  const unique = [...new Set(usernames.filter(Boolean).map((name) => name.replace(/^@/, "").trim().toLowerCase()))];
  const response = await apiClient.post<{ result: AccountSummary[] }>(
    "/account_info/batch",
    { usernames: unique.slice(0, 100) },
    { isAuthRequired: false },
  );
  rememberPeople(response?.result);
  return response?.result || [];
}

/**
 * The addresses that must stay off people lists: banned, adult, spam. For
 * lists read from Supabase (New members), which know nothing about bans or
 * adult flags. Fails open so a slow API never empties a list.
 */
export async function getDiscoveryHidden(addresses: string[]): Promise<Set<string>> {
  const wanted = [...new Set(addresses.filter(Boolean).map((address) => address.toLowerCase()))].slice(0, 200);
  if (wanted.length === 0) return new Set();
  try {
    const response = await apiClient.post<{ result?: { hidden?: string[] } }>(
      "/accounts/discovery-hidden",
      { addresses: wanted },
      { isAuthRequired: false },
    );
    return new Set((response?.result?.hidden || []).map((address) => address.toLowerCase()));
  } catch {
    return new Set();
  }
}

/**
 * Search for users
 */
export async function usersSearch(searchParam: string) {
  const url = `/users_search?searchParam=${encodeURIComponent(searchParam)}`;
  const response = await apiClient.get<ApiResponse<UsersSearchResponse>>(url, { isAuthRequired: true });
  if (response?.success && (response as any).data?.result) {
    rememberPeople(response.data.result);
    return {
      ...response,
      data: {
        ...response.data,
        result: response.data.result.map((user: User) => ({
          ...user,
        })),
      },
    } as typeof response;
  }
  return response;
}

/**
 * Fetch notifications for the authenticated user.
 * @param params - Optional filtering and pagination params
 */
export async function getNotifications(params?: GetNotificationsParams) {
  const cleaned: Record<string, string> = {};
  
  // unreadOnly defaults to true on backend, pass "false" string to get all
  if (params?.unreadOnly === false) {
    cleaned.unreadOnly = 'false';
  }
  if (params?.category) {
    cleaned.category = params.category;
  }
  if (params?.types?.length) {
    cleaned.types = params.types.join(',');
  }
  if (params?.filtered) {
    cleaned.filtered = 'true';
  }
  if (params?.cursor) cleaned.cursor = params.cursor;
  if (params?.page !== undefined) {
    cleaned.page = String(params.page);
  }
  if (params?.limit !== undefined) {
    cleaned.limit = String(params.limit);
  }
  
  const search = new URLSearchParams(cleaned).toString();
  const url = `/notification${search ? `?${search}` : ''}`;
  const response = await apiClient.get<ApiResponse<NotificationsResponse> | NotificationItem[]>(url, { isAuthRequired: true });
  // Flat pages carry the same server rows as the wrapped notification feed.
  if (Array.isArray(response)) {
    return { success: true, data: { result: response.filter(row => row?._id) } };
  }
  return response;
}

/** Mark a single notification as read (PATCH /notification/:id) */
export async function markNotificationAsRead(notificationId: string) {
  if (!notificationId) return null;
  const url = `/notification/${encodeURIComponent(notificationId)}`;
  try {
    return await apiClient.patch<any>(url, {}, { isAuthRequired: true });
  } catch (e) {
    console.warn('[user.service] markNotificationAsRead error', e);
    throw e;
  }
}

export function clearAllNotifications(wallet: string, through: number) {
  return apiClient.post<{ clearedThrough: string }>('/notification/clear-all', { wallet, through }, { isAuthRequired: true });
}

/**
 * Mark all notifications as read.
 * @param category - Optional: Only mark notifications in this category as read
 */
export async function markAllNotificationsAsRead(category?: NotificationCategory) {
  const url = category 
    ? `/notification/mark-all-read?category=${encodeURIComponent(category)}`
    : '/notification/mark-all-read';
  try {
    const response = await apiClient.post<{ message: string; count: number }>(url, {}, { isAuthRequired: true });
    return response;
  } catch (e) {
    console.warn('[user.service] markAllNotificationsAsRead error', e);
    throw e;
  }
}

/**
 * Convenience method to safely refresh current account by preferred identifier.
 * Falls back from username to walletAddress.
 * @param currentUser - The current user to refresh
 */
export async function refreshAccount(currentUser: User | null) {
  if (!currentUser) return null;
  const key = currentUser.username || currentUser.walletAddress;
  if (!key) return currentUser;
  try {
    const res: any = await getAccount(key);
    if (res?.success && res.data?.result) return res.data.result as User;
    return currentUser;
  } catch (e) {
    console.warn('[user.service] refreshAccount error', e);
    return currentUser;
  }
}


function resolveAddress(userOrAddress: User | string): string | undefined {
  if (typeof userOrAddress === 'string') return userOrAddress;
  return userOrAddress?.walletAddress || userOrAddress?.address as any;
}

/**
 * Fetch on-demand user videos (postType=video). Allows optional filtering & pagination.
 */
export async function getUserVideos(userOrAddress: User | string, params?: UserContentSearchParams): Promise<GetNFTsResponse> {
  const address = resolveAddress(userOrAddress);
  if (!address) return { result: [] };
  const searchParams: SearchParams = {
    minter: address,
    address,
    unit: params?.unit ?? 40,
    postType: 'video',
    sortMode: params?.type, // maps provided type -> sortMode used by backend
    sortBy: params?.sortBy,
    sortOrder: params?.sortOrder,
    sort: params?.sort,
    category: params?.category === 'All' ? undefined : params?.category,
    range: params?.range,
    q: params?.q,
    page: params?.page,
    isPPV: params?.isPPV,
    hasBounty: params?.hasBounty,
    isLocked: params?.isLocked,
  };
  const page = await getNFTs(searchParams);
  return searchParams.q?.trim() ? { ...page, result: profileSearchRows(page.result, address) } : page;
}

/**
 * Fetch user live streams. sortMode='live' was never a real /feed sort — the
 * server ignored it and returned every post type; the live filter is postType.
 */
export async function getUserLiveVideos(userOrAddress: User | string, params?: UserContentSearchParams): Promise<GetNFTsResponse> {
  const address = resolveAddress(userOrAddress);
  if (!address) return { result: [] };
  const searchParams: SearchParams = {
    minter: address,
    owner: address,
    address,
    unit: params?.unit ?? 40,
    postType: 'live',
    sortMode: 'new',
    page: params?.page,
  };
  return getNFTs(searchParams);
}


export interface PostsParams {
  page?: number;
  unit?: number;
  /**
   * Watch history only. The endpoint filters on it, and asking for `video`
   * is what keeps "hide watched" from acting on an image that merely sat on
   * screen long enough to count as viewed.
   */
  postType?: string;
}

/**
 * Fetch posts liked by the authenticated user.
 * Endpoint: GET /liked_videos?page=<page>&limit=<limit>
 */
export async function getLikedPosts(params?: PostsParams): Promise<GetNFTsResponse> {
  const page1 = (params?.page ?? 0) + 1;
  const limit = params?.unit ?? 20;
  const query = new URLSearchParams({ page: String(page1), limit: String(limit) }).toString();
  const url = `/liked_videos?${query}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    const wrapper = (res?.data?.result ?? res?.result ?? res) as any;
    const items = Array.isArray(wrapper) ? wrapper : Array.isArray(wrapper?.items) ? wrapper.items : [];
    const pagination = res?.data?.pagination ?? res?.pagination;
    return { result: items, totalCount: pagination?.totalCount, page: pagination?.page, hasMore: pagination?.hasMore } as GetNFTsResponse;
  } catch (e) {
    console.warn('[user.service] getLikedPosts error', e);
    throw e;
  }
}

/** @deprecated Use getLikedPosts instead */
export async function getLikedNFTs(address: string, params?: PostsParams): Promise<GetNFTsResponse> {
  return getLikedPosts(params);
}


/**
 * Fetch posts created by the authenticated user.
 * Endpoint: GET /myPosts?page=<page>&limit=<limit>
 */
export async function getMyPosts(params?: PostsParams): Promise<GetNFTsResponse> {
  const page1 = (params?.page ?? 0) + 1;
  const limit = params?.unit ?? 20;
  const query = new URLSearchParams({ page: String(page1), limit: String(limit) }).toString();
  const url = `/myPosts?${query}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    const wrapper = (res?.data?.result ?? res?.result ?? res) as any;
    const items = Array.isArray(wrapper) ? wrapper : Array.isArray(wrapper?.items) ? wrapper.items : [];
    const pagination = res?.data?.pagination ?? res?.pagination;
    return { result: items, totalCount: pagination?.totalCount, page: pagination?.page, hasMore: pagination?.hasMore } as GetNFTsResponse;
  } catch (e) {
    console.warn('[user.service] getMyPosts error', e);
    throw e;
  }
}


/**
 * Fetch posts saved by the authenticated user.
 * Endpoint: GET /savedPosts?page=<page>&limit=<limit>
 */
export async function getSavedPosts(params?: PostsParams & { postOrder?: 'newest' | 'oldest' }): Promise<GetNFTsResponse> {
  const page1 = (params?.page ?? 0) + 1;
  const limit = params?.unit ?? 20;
  const query = new URLSearchParams({ page: String(page1), limit: String(limit) });
  if (params?.postOrder) query.set('postOrder', params.postOrder);
  const url = `/savedPosts?${query}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    const wrapper = (res?.data?.result ?? res?.result ?? res) as any;
    const items = Array.isArray(wrapper) ? wrapper : Array.isArray(wrapper?.items) ? wrapper.items : [];
    const pagination = res?.data?.pagination ?? res?.pagination;
    return { result: items, totalCount: pagination?.totalCount, page: pagination?.page, hasMore: pagination?.hasMore } as GetNFTsResponse;
  } catch (e) {
    console.warn('[user.service] getSavedPosts error', e);
    throw e;
  }
}


export async function getUnlockedPosts(params?: PostsParams): Promise<GetNFTsResponse> {
  const page1 = (params?.page ?? 0) + 1;
  const limit = params?.unit ?? 20;
  const query = new URLSearchParams({ page: String(page1), limit: String(limit) }).toString();
  const url = `/unlockedPosts?${query}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    const wrapper = (res?.data?.result ?? res?.result ?? res) as any;
    const items = Array.isArray(wrapper) ? wrapper : Array.isArray(wrapper?.items) ? wrapper.items : [];
    const pagination = res?.data?.pagination ?? res?.pagination;
    return { result: items, totalCount: pagination?.totalCount, page: pagination?.page, hasMore: pagination?.hasMore } as GetNFTsResponse;
  } catch (e) {
    console.warn('[user.service] getUnlockedPosts error', e);
    throw e;
  }
}


/**
 * `fields: 'ids'` asks for post numbers only (`{ tokenId, lastWatchedAt }`
 * rows): the API skips building the posts, and one call may carry up to 500.
 */
export async function getWatchHistory(params?: PostsParams & { fields?: 'ids' }): Promise<GetNFTsResponse> {
  const page1 = (params?.page ?? 0) + 1;
  const limit = params?.unit ?? 20;
  const query = new URLSearchParams({
    page: String(page1),
    limit: String(limit),
    ...(params?.postType ? { postType: params.postType } : {}),
    ...(params?.fields ? { fields: params.fields } : {}),
  }).toString();
  const url = `/my_watched_nfts?${query}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    const wrapper = (res?.data?.result ?? res?.result ?? res) as any;
    const items = Array.isArray(wrapper) ? wrapper : Array.isArray(wrapper?.items) ? wrapper.items : [];
    const pagination = res?.data?.pagination ?? res?.pagination;
    return { result: items, totalCount: pagination?.totalCount, page: pagination?.page, hasMore: pagination?.hasMore } as GetNFTsResponse;
  } catch (e) {
    console.warn('[user.service] getWatchHistory error', e);
    throw e;
  }
}

export async function clearWatchHistory(): Promise<{ result: boolean; deleted: number }> {
  return apiClient.delete('/my_watched_nfts', { isAuthRequired: true });
}

/**
 * Get paginated follow list (followers or following) for a user.
 * Endpoint (GET): /follow_list/{address}
 */
export async function getFollowList(params: GetFollowListParams): Promise<FollowListResponse> {
  const { address, type, page = 1, limit = 20, search, sortBy, sortOrder, filter, only } = params;
  const queryParams = new URLSearchParams();
  queryParams.set('type', type);
  queryParams.set('page', String(page));
  queryParams.set('limit', String(limit));
  if (search) queryParams.set('search', search);
  if (sortBy) queryParams.set('sortBy', sortBy);
  if (sortOrder) queryParams.set('sortOrder', sortOrder);
  if (filter) queryParams.set('filter', filter);
  if (only?.length) queryParams.set('only', only.slice(0, 100).join(','));

  const url = `/follow_list/${encodeURIComponent(address)}?${queryParams.toString()}`;
  const res = await apiClient.get<FollowListResponse>(url, { isAuthRequired: true });
  rememberPeople(res?.result?.items?.map((item) => item.user));
  return res;
}

/** Friends, following and followers counts for the My Network tabs. */
export async function getNetworkCounts(address: string): Promise<NetworkCounts> {
  const res = await apiClient.get<{ result?: NetworkCounts }>(
    `/network_counts/${encodeURIComponent(address)}`,
    { isAuthRequired: true },
  );
  if (!res?.result || typeof res.result !== 'object') throw new Error('network_counts unavailable');
  return res.result;
}

/**
 * People the signed-in viewer follows who also follow `address`, intersected
 * on the server over the full lists. `totalCount` is the true number.
 */
export async function getMutualFollowers(
  address: string,
  limit = 5,
): Promise<{ items: FollowListItem[]; totalCount: number }> {
  const url = `/mutual_followers/${encodeURIComponent(address)}?limit=${limit}`;
  const res = await apiClient.get<{ result?: { items?: FollowListItem[]; totalCount?: number } }>(url, { isAuthRequired: true });
  const raw = res?.result;
  if (!raw || !Array.isArray(raw.items)) throw new Error("mutual_followers unavailable");
  const items = raw.items.filter((i) => i?.user?.address);
  rememberPeople(items.map((item) => item.user));
  return { items, totalCount: typeof raw.totalCount === "number" ? raw.totalCount : items.length };
}


/**
 * Response from the follow endpoint.
 * When the target has a private account, status will be 'pending' (follow request sent).
 * When the target has a public account, status will be 'following' (instant follow).
 */
export interface FollowResponse {
  status: 'following' | 'pending' | 'unfollowed' | 'cancelled';
  isPrivateAccount?: boolean;
  wasPending?: boolean;
}

/** Every Follow button that asks about this person hears of the change at once. */
function noteFollowStatus(viewer: string, target: string, status: FollowResponse['status']) {
  queryClient.setQueryData<IsFollowingResult>(['user-follow-status', viewer.toLowerCase(), target.toLowerCase()], {
    isFollowing: status === 'following',
    isFollowRequestPending: status === 'pending',
  });
}

/**
 * Follow a user (follower -> following). Uses the /request_follow endpoint.
 * Endpoint (POST): /request_follow
 *
 * Returns FollowResponse so callers can distinguish between instant follow and pending request.
 */
export async function followUser(followerAddress: string, followingAddress: string): Promise<FollowResponse> {
  // A timed-out GET can be replayed by the relay after the server created the request.
  const res = await apiClient.post<any>(
    '/request_follow',
    { following: followingAddress.toLowerCase() },
    { isAuthRequired: true },
  );
  const body = res?.data ?? res;
  const payload = body?.result && typeof body.result === 'object' ? body.result : body;
  const rawStatus: unknown = payload?.status ?? body?.status;
  const status = rawStatus === 'pending' || rawStatus === 'unfollowed' || rawStatus === 'cancelled'
    ? rawStatus
    : 'following';
  // Signed by the wallet's follow key in the background (libs/follow-graph).
  if (status === 'following') signFollow('follow', followerAddress, followingAddress);
  if (status === 'following' || status === 'pending') noteFollow();
  noteFollowStatus(followerAddress, followingAddress, status);
  return {
    status,
    isPrivateAccount: !!(payload?.isPrivateAccount ?? body?.isPrivateAccount),
    wasPending: !!(payload?.wasPending ?? body?.wasPending),
  };
}

export interface FollowBatchResult {
  address: string;
  ok: boolean;
  status?: string;
  error?: string;
}

/**
 * Follows up to 100 people in one call ("Follow back all"), so a long list
 * doesn't trip the per-request rate limit.
 */
export async function followUsersBatch(addresses: string[]): Promise<FollowBatchResult[]> {
  const res = await apiClient.post<{ result: boolean; results: FollowBatchResult[] }>(
    "/request_follow/batch",
    { addresses: addresses.map((address) => address.toLowerCase()) },
    { isAuthRequired: true },
  );
  const payload: any = (res as any)?.data ?? res;
  // Signed later by the daily catch-up in libs/follow-graph.
  return Array.isArray(payload?.results) ? payload.results : [];
}

/**
 * Unfollow a user (or cancel a pending follow request).
 * Endpoint (GET): /request_follow?address=<follower>&following=<target>&unFollowing=true
 */
export async function unfollowUser(followerAddress: string, followingAddress: string): Promise<FollowResponse> {
  const url = `/request_follow?address=${encodeURIComponent(followerAddress)}&following=${encodeURIComponent(followingAddress)}&unFollowing=true`;
  const res = await apiClient.get<any>(url, { isAuthRequired: true });
  const payload = res?.data?.result || res?.result || res;
  const body: any = (res as any)?.data ?? res;
  const wasPending = !!(payload?.wasPending ?? body?.wasPending);
  // Cancelling a pending request is not unfollowing someone.
  if (!wasPending) noteUnfollow(typeof body?.followsYou === 'boolean' ? body.followsYou : undefined);
  if (!wasPending) signFollow('unfollow', followerAddress, followingAddress);
  breakFollowRun();
  noteFollowStatus(followerAddress, followingAddress, 'unfollowed');
  return {
    status: payload?.status || 'unfollowed',
    isPrivateAccount: !!payload?.isPrivateAccount,
    wasPending,
  };
}

/** Unfollows up to 100 people picked in the Following list. Nobody is told. Answers who could not be. */
export async function unfollowUsersBatch(followerAddress: string, picked: string[]): Promise<string[]> {
  const addresses = picked.map((address) => address.toLowerCase());
  const res: any = await apiClient.post<any>('/unfollow_batch', { addresses }, { isAuthRequired: true });
  const body = res?.data ?? res;
  if (!body?.result) throw new Error(body?.error || 'Could not unfollow');
  const failed: string[] = (body.failed ?? []).map((address: string) => address.toLowerCase());
  for (const address of addresses) {
    if (failed.includes(address)) continue;
    signFollow('unfollow', followerAddress, address);
    noteFollowStatus(followerAddress, address, 'unfollowed');
  }
  return failed;
}

export interface NonFollowerJob {
  running: boolean;
  total: number;
  done: number;
  failed: number;
}

/** How many people you follow who do not follow you back (accepted follows only). */
export async function getNonFollowerCount(): Promise<{ count: number; job: NonFollowerJob | null }> {
  const res: any = await apiClient.get<any>('/non_followers/count', { isAuthRequired: true });
  const body = res?.data ?? res;
  return { count: Number(body?.count) || 0, job: body?.job ?? null };
}

/** Starts the server-side job that unfollows all of them, in the background. */
export async function unfollowAllNonFollowers(): Promise<NonFollowerJob> {
  const res: any = await apiClient.post<any>('/non_followers/unfollow', {}, { isAuthRequired: true });
  const body = res?.data ?? res;
  if (!body?.job) throw new Error(body?.error || 'Could not start');
  return body.job;
}

export async function getUnfollowNonFollowersStatus(): Promise<NonFollowerJob | null> {
  const res: any = await apiClient.get<any>('/non_followers/unfollow/status', { isAuthRequired: true });
  const body = res?.data ?? res;
  return body?.job ?? null;
}


export type BulkFollowAudience = 'active' | 'avatar' | 'badge' | 'everyone';

export interface BulkFollowJob {
  running: boolean;
  audience: BulkFollowAudience;
  total: number;
  done: number;
  failed: number;
}

/** How many people each "Follow all" group would add (already followed, blocked, muted and private accounts left out). */
export async function getBulkFollowOptions(): Promise<{ options: Record<BulkFollowAudience, number>; job: BulkFollowJob | null }> {
  const res: any = await apiClient.get<any>('/bulk_follow/options', { isAuthRequired: true });
  const body = res?.data ?? res;
  const o = body?.options ?? {};
  return {
    options: { active: Number(o.active) || 0, avatar: Number(o.avatar) || 0, badge: Number(o.badge) || 0, everyone: Number(o.everyone) || 0 },
    job: body?.job ?? null,
  };
}

/** Starts the server-side job that follows the whole group, quietly and in steps. */
export async function startBulkFollow(audience: BulkFollowAudience): Promise<BulkFollowJob> {
  const res: any = await apiClient.post<any>('/bulk_follow', { audience }, { isAuthRequired: true });
  const body = res?.data ?? res;
  if (!body?.job) throw new Error(body?.error || 'Could not start');
  return body.job;
}

export async function getBulkFollowStatus(): Promise<BulkFollowJob | null> {
  const res: any = await apiClient.get<any>('/bulk_follow/status', { isAuthRequired: true });
  const body = res?.data ?? res;
  return body?.job ?? null;
}

export interface RemoveFollowerResponse {
  status: boolean;
  message: string;
}

/**
 * Remove a user from your followers list (like Instagram's "Remove Follower").
 * The removed user is not notified.
 * Endpoint (POST, AuthGuard): /api/followers/remove
 */
export async function removeFollower(followerAddress: string): Promise<RemoveFollowerResponse> {
  const res = await apiClient.post<any>("/followers/remove", { address: followerAddress }, { isAuthRequired: true });
  const payload = res?.data?.result || res?.result || res;
  return {
    status: !!payload?.status,
    message: payload?.message || "Follower removed",
  };
}


export interface IsFollowingResult {
  isFollowing: boolean;
  isFollowRequestPending?: boolean;
}

export async function getFollowStatusBatch(targets: string[], viewer: string): Promise<Record<string, IsFollowingResult>> {
  const response = await apiClient.post<any>('/is_following/batch', { targets, viewer: viewer.toLowerCase() }, { isAuthRequired: true });
  return response?.data?.result ?? response?.result ?? response;
}

/**
 * Lightweight check if the authenticated viewer is following target.
 * Also returns isFollowRequestPending for private accounts.
 * Endpoint (GET, AuthGuard): /is_following?target=<targetAddress>
 */
export async function getFollowStatus(targetAddress: string): Promise<IsFollowingResult> {
  if (!targetAddress) return { isFollowing: false, isFollowRequestPending: false };
  const url = `/is_following?target=${encodeURIComponent(targetAddress)}`;
  const res = await apiClient.get<any>(url, { isAuthRequired: true });
  const payload = res?.data?.result ?? res?.result ?? res;
  return {
    isFollowing: typeof payload === 'boolean' ? payload : !!payload?.isFollowing,
    isFollowRequestPending: typeof payload === 'boolean' ? false : !!payload?.isFollowRequestPending,
  };
}

/** Your bell for one creator: every post and live, lives only (default) or nothing. */
export type CreatorBell = "all" | "live" | "off";

/** null when you don't follow them. Throws when the server can't answer. */
export async function getCreatorBell(targetAddress: string): Promise<CreatorBell | null> {
  const res = await apiClient.get<any>(`/bell?target=${encodeURIComponent(targetAddress)}`, { isAuthRequired: true });
  const bell = (res?.data?.result ?? res?.result ?? res)?.bell;
  return bell === "all" || bell === "live" || bell === "off" ? bell : null;
}

export async function setCreatorBell(targetAddress: string, mode: CreatorBell): Promise<CreatorBell> {
  const res = await apiClient.post<any>("/bell", { target: targetAddress, mode }, { isAuthRequired: true });
  return (res?.data?.result ?? res?.result)?.bell ?? mode;
}

export async function isFollowing(targetAddress: string): Promise<IsFollowingResult> {
  try {
    return await getFollowStatus(targetAddress);
  } catch (e) {
    // Treat failures as not-following to keep UI permissive
    return { isFollowing: false, isFollowRequestPending: false };
  }
}


/** A single follow request item from the /follow-requests endpoint */
export interface FollowRequestItem {
  requestId: string;
  requestedAt: string;
  user: {
    address: string;
    username?: string;
    displayName?: string;
    avatarImageUrl?: string;
    badgeBalance?: number;
    badgeLock?: { tier: string; requirement: number } | null;
    hideBadgeAndBalance?: boolean;
  };
}

export interface FollowRequestsResponse {
  status: boolean;
  items: FollowRequestItem[];
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
    hasMore: boolean;
  };
}

/**
 * Get pending follow requests for the authenticated user.
 * Endpoint (GET): /follow-requests?page=<page>&limit=<limit>
 */
export async function getFollowRequests(page = 1, limit = 20): Promise<FollowRequestsResponse> {
  const url = `/follow-requests?page=${page}&limit=${limit}`;
  const res = await apiClient.get<any>(url, { isAuthRequired: true });
  // apiClient returns parsed JSON directly; normalize possible wrappers
  const payload = res?.data || res;
  return {
    status: payload?.status === true && Array.isArray(payload?.items),
    items: Array.isArray(payload?.items) ? payload.items : [],
    pagination: payload?.pagination || { page, limit, totalCount: 0, totalPages: 0, hasMore: false },
  };
}

export async function allPendingFollowRequests(): Promise<FollowRequestItem[]> {
  const rows = new Map<string, FollowRequestItem>();
  for (let page = 1; ; page++) {
    const response = await getFollowRequests(page, 50);
    if (!response.status) throw new Error('Could not read follow requests');
    const before = rows.size;
    for (const row of response.items) {
      if (!row.requestId) throw new Error('Missing follow request ID');
      rows.set(row.requestId, row);
    }
    if (!response.pagination.hasMore) return [...rows.values()];
    if (rows.size === before || page >= (response.pagination.totalPages ?? 1000)) throw new Error('Follow request list changed');
  }
}

function confirmedDecision(response: any) {
  const result = response?.data ?? response;
  const flags = [response?.success, response?.status, result?.result, result?.success, result?.status, result];
  if (result?.error || flags.includes(false) || !flags.includes(true)) throw new Error('Follow decision was not confirmed');
  return result;
}

export async function acceptFollowRequest(requestId: string) {
  const url = `/follow-requests/${encodeURIComponent(requestId)}/accept`;
  return confirmedDecision(await apiClient.post<any>(url, {}, { isAuthRequired: true }));
}

/**
 * Reject (decline) a follow request.
 * Endpoint (POST): /follow-requests/:requestId/reject
 */
export async function rejectFollowRequest(requestId: string) {
  const url = `/follow-requests/${encodeURIComponent(requestId)}/reject`;
  return confirmedDecision(await apiClient.post<any>(url, {}, { isAuthRequired: true }));
}

/**
 * Accept all pending follow requests at once.
 * Endpoint (POST): /follow-requests/accept-all
 */
export async function acceptAllFollowRequests(requestIds?: string[]): Promise<{ status: boolean; message: string; accepted: number }> {
  return confirmedDecision(await apiClient.post<any>('/follow-requests/accept-all', requestIds ? { requestIds } : {}, { isAuthRequired: true }));
}

/**
 * Reject all pending follow requests at once.
 * Endpoint (POST): /follow-requests/reject-all
 */
export async function rejectAllFollowRequests(requestIds?: string[]): Promise<{ status: boolean; message: string; rejected: number }> {
  return confirmedDecision(await apiClient.post<any>('/follow-requests/reject-all', requestIds ? { requestIds } : {}, { isAuthRequired: true }));
}


/** Author info nested inside each comment from the user comments endpoint. */
export interface UserReplyAuthor {
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  /** Staked DHB and grandfathered tier — the badge beside the name. */
  badgeBalance?: number;
  badgeLock?: { tier: string; requirement: number } | null;
  hideBadgeAndBalance?: boolean;
}

/**
 * Post context attached to each comment. The comments endpoint sends only a
 * sliver — tokenId, name, imageUrl, postType and the minter as a bare
 * address; the rest is filled from the full post (nftToReplyPost).
 */
export interface UserReplyPost {
  tokenId: number;
  name?: string;
  title?: string;
  description?: string;
  articleBody?: string;
  imageUrl?: string;
  imageUrls?: string[];
  thumbnailUrl?: string;
  thumbnail_url?: string;
  videoUrl?: string;
  /** HLS master playlist key; see UnifiedFeedItem.hlsUrl. */
  hlsUrl?: string;
  postType?: string;
  createdAt?: string;
  minter?: string;
  minterUsername?: string;
  minterDisplayName?: string;
  minterAvatarUrl?: string;
  /** The minter's account row — name, avatar, badge — once the full post is known. */
  minterUser?: UserReplyAuthor;
  /** The server sent the whole post with the reply: nothing to look up. */
  full?: boolean;
}

/** The parent comment snippet (only present when isReply=true and the parent still exists). */
export interface UserReplyParentComment {
  id: number;
  content?: string;
  imageUrl?: string | null;
  gifUrl?: string | null;
  audioUrl?: string | null;
  audioDuration?: number;
  address?: string;
  createdAt?: string;
  author?: UserReplyAuthor;
}

/** A single comment/reply item returned by GET /users/{address}/comments. */
export interface UserReplyItem {
  id: number;
  tokenId: number;
  content: string;
  imageUrl?: string;
  gifUrl?: string;
  audioUrl?: string;
  audioDuration?: number;
  isHidden?: boolean;
  address: string;
  parentId: number | null;
  isReply: boolean;
  likeCount: number;
  isLiked: boolean;
  author: UserReplyAuthor;
  parentComment?: UserReplyParentComment;
  post: UserReplyPost;
  createdAt: string;
}

export interface UserRepliesPagination {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
  hasMore: boolean;
}

export interface GetUserRepliesParams {
  address: string;
  page?: number;
  limit?: number;
  type?: "all" | "comment" | "reply";
}

export interface GetUserRepliesResponse {
  result: {
    items: UserReplyItem[];
    pagination: UserRepliesPagination;
  };
}

/**
 * Fetch comments/replies made by a user (the "Replies" tab).
 * Endpoint: GET /users/{address}/comments?page=<page>&limit=<limit>&type=<type>
 */
export async function getUserReplies(params: GetUserRepliesParams): Promise<GetUserRepliesResponse> {
  const { address, page = 1, limit = 20, type } = params;
  const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (type && type !== "all") qs.set("type", type);
  const url = `/users/${encodeURIComponent(address)}/comments?${qs.toString()}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    const wrapper = res?.data ?? res;
    // Normalise: API returns { status, result: { items, pagination } }
    const items = wrapper?.result?.items ?? wrapper?.items ?? [];
    const pagination = wrapper?.result?.pagination ?? wrapper?.pagination ?? {
      page,
      limit,
      totalCount: items.length,
      totalPages: 1,
      hasMore: false,
    };
    return { result: { items, pagination } };
  } catch (e) {
    console.warn("[user.service] getUserReplies error", e);
    throw e;
  }
}


export interface SuggestedAccountMutualConnection {
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
}

export type SuggestedAccountReason =
  | "follows_you"
  | "followed_by_people_you_know"
  | "engagement_overlap"
  | "suggested";

export interface SuggestedAccount {
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  /** Profile banner path, as the profile API returns it. */
  coverImageUrl?: string | null;
  aboutMe?: string;
  followers: number;
  followings: number;
  uploads: number;
  badgeBalance: number;
  isPrivate: boolean;
  createdAt: string;
  followsYou: boolean;
  mutualConnections?: SuggestedAccountMutualConnection[];
  reason: SuggestedAccountReason;
  /** Public profile settings, when the API includes them. */
  customs?: Record<string, unknown> | null;
}

export interface GetSuggestedAccountsResponse {
  status: boolean;
  result: {
    items: SuggestedAccount[];
  };
}

export interface SuggestedAccountsPage {
  items: SuggestedAccount[];
  hasMore: boolean;
}

/**
 * Fetch one page of suggested accounts.
 *
 * Endpoint: GET /suggested-accounts?limit=<n>&page=<n>, auth required. It pages
 * the same way the web carousel drives it. Older callers took the first page
 * only and treated the rail as a fixed set, which is why following everyone on
 * it left a dead row until the whole batch was replaced.
 *
 * `hasMore` prefers the server's pagination block and falls back to "the page
 * came back full", which is the same inference web makes.
 */
export async function getSuggestedAccounts(
  limit: number = 10,
  page: number = 1,
): Promise<SuggestedAccountsPage> {
  try {
    const url = `/suggested-accounts?limit=${limit}&page=${page}`;
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    const wrapper = res?.data ?? res;
    const result = wrapper?.result ?? wrapper;
    const items: SuggestedAccount[] = result?.items ?? wrapper?.items ?? [];
    const pagination = result?.pagination ?? wrapper?.pagination;
    let hasMore = items.length >= limit;
    if (pagination) {
      const current = Number(pagination.page ?? page);
      const totalPages = Number(pagination.totalPages ?? 0);
      hasMore =
        typeof pagination.hasMore === "boolean"
          ? pagination.hasMore
          : totalPages > 0
            ? current < totalPages
            : hasMore;
    }
    rememberPeople(items);
    return { items, hasMore };
  } catch (e) {
    console.warn("[user.service] getSuggestedAccounts error", e);
    return { items: [], hasMore: false };
  }
}


/**
 * The endless Who to follow list: everyone you don't follow, a page at a time.
 * `active` (feed) puts recently active, complete profiles first; `newest`
 * (Explore) the newest sign-ups. Empty profiles come last on both.
 * `nextCursor` is null once everyone has been shown. Throws on failure so the
 * caller can fall back to the old picks.
 */
export async function getRankedSuggestions(
  sort: "active" | "newest",
  cursor: string | null,
  limit: number = 10,
): Promise<{ items: SuggestedAccount[]; nextCursor: string | null }> {
  const params = `sort=${sort}&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
  const res = await apiClient.get<any>(`/suggested-accounts?${params}`, { isAuthRequired: true });
  const wrapper = res?.data ?? res;
  const result = wrapper?.result ?? wrapper;
  // Only an explicit null means the ranked list is exhausted. An error
  // envelope or an unranked response must not permanently stop pagination.
  if (!Array.isArray(result?.items) ||
      (result.nextCursor !== null && (typeof result.nextCursor !== "string" || !result.nextCursor))) {
    throw new Error("Invalid ranked suggestions page");
  }
  rememberPeople(result.items);
  return { items: result.items, nextCursor: result.nextCursor };
}

export interface RepostItem {
  repostId: string;
  repostedAt: string;
  tokenId: number;
  postType?: 'video' | 'feed-images' | 'feed-simple' | 'feed-audio';
  /** The original post data (same shape as feed items) */
  originalPost?: any;
}

export interface GetUserRepostsParams {
  address: string;
  page?: number;
  limit?: number;
}

export interface GetUserRepostsResponse {
  result: RepostItem[];
  pagination?: { page: number; limit: number; totalCount: number; hasMore: boolean };
}

/**
 * Fetch posts reposted by a user.
 * Endpoint: GET /user/{address}/reposts?page=<page>&limit=<limit>
 * 
 * TODO: Wire up when backend endpoint is available.
 */
export async function getUserReposts(params: GetUserRepostsParams): Promise<GetUserRepostsResponse> {
  const { address, page = 1, limit = 20 } = params;
  const query = new URLSearchParams({ page: String(page), limit: String(limit) }).toString();
  const url = `/user/${encodeURIComponent(address)}/reposts?${query}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: false });
    const wrapper = res?.data ?? res;
    return {
      result: Array.isArray(wrapper?.result) ? wrapper.result : [],
      pagination: wrapper?.pagination,
    };
  } catch (e) {
    console.warn('[user.service] getUserReposts error', e);
    throw e;
  }
}

/**
 * One post's own backdrop (Token.postBg, "id|#a,#b,#c|postbgs/key"), or every
 * post's with tokenId "all". An empty postBg puts the post back on the profile
 * backdrop. `file` is a new picture, GIF or video for a "photo" backdrop.
 */
export async function setPostBackground(tokenId: string | number, postBg: string, file?: unknown): Promise<string> {
  const form = new FormData();
  form.append('tokenId', String(tokenId));
  form.append('postBg', postBg);
  if (file) form.append('postBgImg', file as any);
  const body = await apiClient.post<any>('/post_background', form, { isAuthRequired: true });
  if (body?.error || body?.result === false) throw new Error(body?.error_msg || body?.message || 'Post background failed');
  return typeof body?.postBg === 'string' ? body.postBg : '';
}

/**
 * "Remove me": take the signed-in account's @tag out of another profile's bio.
 * Their name stays as plain text. Endpoint (POST, AuthGuard): /api/bio_tag/remove
 */
export async function removeBioTag(ownerAddress: string): Promise<{ removed: boolean }> {
  const res = await apiClient.post<any>("/bio_tag/remove", { address: ownerAddress.toLowerCase() }, { isAuthRequired: true });
  const payload = res?.data || res;
  if (payload?.result === false) throw new Error(payload?.error || "Could not remove the tag");
  return { removed: !!payload?.removed };
}

/**
 * "Not interested" on a post: hides it from your feeds and shows fewer like it.
 * The answer lists the post's topics for the follow-up choices; a second call
 * with `choice` narrows it: fewer from the creator, or fewer about one topic.
 * Endpoint (POST, AuthGuard): /api/not_interested
 */
export async function setNotInterested(
  tokenId: number,
  undo = false,
  choice?: { scope: "post" | "creator" | "topic"; topic?: string },
): Promise<{ topics: string[] }> {
  const body: Record<string, unknown> = { tokenId, undo };
  if (choice) {
    body.scope = choice.scope;
    if (choice.topic) body.topic = choice.topic;
  }
  const res = await apiClient.post<any>("/not_interested", body, { isAuthRequired: true });
  const payload = res?.data || res;
  if (payload?.result === false) throw new Error(payload?.error || "Could not save that");
  const topics = Array.isArray(payload?.topics) ? payload.topics : [];
  return { topics: topics.filter((x: unknown): x is string => typeof x === "string" && !!x.trim()).slice(0, 2) };
}

export type NotInterestedAccount = {
  address: string;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
};

/**
 * The people whose posts you see fewer of after "Not interested" (picked
 * "Fewer from @name", or two of their posts). Settings > Privacy lists them.
 * Endpoint (GET, AuthGuard): /api/not_interested/accounts
 */
export async function getNotInterestedAccounts(): Promise<NotInterestedAccount[]> {
  const res = await apiClient.get<any>("/not_interested/accounts", { isAuthRequired: true });
  const payload = res?.data || res;
  if (payload?.result === false) throw new Error(payload?.error || "Could not load that");
  return Array.isArray(payload?.items) ? payload.items : [];
}

/** Show someone's posts again. Endpoint (POST, AuthGuard): /api/not_interested/accounts/remove */
export async function removeNotInterestedAccount(address: string): Promise<void> {
  const res = await apiClient.post<any>("/not_interested/accounts/remove", { address }, { isAuthRequired: true });
  const payload = res?.data || res;
  if (payload?.result === false) throw new Error(payload?.error || "Could not save that");
}
