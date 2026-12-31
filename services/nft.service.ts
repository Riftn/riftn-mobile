import { paysOwnGas } from "../libs/own-gas";
import { apiClient } from "../libs";
import { markPostCommented } from "../hooks/useViewerCommentedPost";
import i18n from "i18next";
import { normalizeCategoryList } from "../libs/strings.util";
import { loadFeedInterests, orderByInterests } from "../libs/feed-interests";
import { streamInfoKeys } from "../config/constants";
import type { PostReaction } from "../libs/reactions";
import { rememberAppliedWeight } from "../libs/known-weight";
import { xhrUploadFormData } from "../libs/xhr-upload";
import { ResumableUnsupportedError, resumableUploadFile } from "../libs/resumable-upload";
import { translateCopy as _translateCopy } from '../i18n/copy';
import { rememberAuthor, rememberPeople } from "../libs/known-people";

export interface SearchParams {
  search?: string;
  q?: string; // alias
  sort?: string;
  sortMode?: string;
  /**
   * Explicit ordering, when a caller knows exactly what it wants rather than
   * naming a preset. Takes precedence over `sortMode`/`sort`, which resolve
   * through a fixed table that has no ascending direction at all — "oldest
   * first" cannot be expressed as a preset.
   */
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  range?: string | number;
  category?: string;
  address?: string; // viewer / current user address
  page?: number;
  postType?: string; // e.g. 'live', 'vod', 'clip'
  minter?: string;
  owner?: string;
  unit?: number; // page size
  /** Monetisation lanes. Only ever sent as `true` — `false` would exclude free posts. */
  isPPV?: boolean;
  hasBounty?: boolean;
  isLocked?: boolean;
}
export interface StreamInfo {
  allowLyricSongs?: boolean;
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

export interface VoteInfo { for?: number; against?: number; total?: number; }

export interface GetNFTsResult {
  id?: string;
  tokenId?: string;
  name: string;
  description?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  videoDuration?: number; // seconds
  createdAt: string;
  status?: string; // live, ended, etc.
  views?: number;
  totalViews?: number;
  likes?: number;
  totalVotes?: VoteInfo;
  minter?: string;
  minterDisplayName?: string;
  minterAvatarUrl?: string;
  minterStaked?: number;
  streamInfo?: StreamInfo;
  isOwner?: boolean;
  isUnlocked?: boolean;
  [key: string]: any; // allow forward compatibility
}

export interface GetNFTsResponse { result: GetNFTsResult[]; [k: string]: any }

function removeUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  (Object.entries(obj) as [keyof T, any][]).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") (out as any)[k] = v;
  });
  return out;
}

function objectToGetParams(obj?: Record<string, any>): string {
  if (!obj) return "";
  const entries = Object.entries(obj);
  if (!entries.length) return "";
  const query = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  return `?${query}`;
}

// /feed only understands this sortBy set; anything else is silently ignored
// server-side and the feed comes back in the default (likes) order.
const FEED_SORT_BY = new Set(["likes", "views", "createdAt", "tips", "comments", "random", "score"]);

export function resolveFeedSort(mode?: string): { sortBy?: string; sortOrder?: string } {
  if (!mode) return {};
  switch (mode) {
    case "new":
      return { sortBy: "createdAt", sortOrder: "desc" };
    case "popular":
      return { sortBy: "likes", sortOrder: "desc" };
    case "trending":
      return { sortBy: "views", sortOrder: "desc" };
    case "by-comments":
      return { sortBy: "comments", sortOrder: "desc" };
    default:
      return FEED_SORT_BY.has(mode) ? { sortBy: mode } : {};
  }
}

// 'feed-all' is a /search alias, not a /feed filter value — /feed applies no
// filter at all for unknown postTypes, so omit the param instead.
export function resolveFeedPostType(postType?: string): string | undefined {
  if (!postType || postType === "all" || postType === "feed-all") return undefined;
  return postType;
}

export async function getNFTs(params?: SearchParams): Promise<GetNFTsResponse> {
  const baseParams: Record<string, any> = {
    search: params?.search || params?.q,
    // Explicit ordering wins: the preset table has no ascending direction.
    ...(params?.sortBy
      ? { sortBy: params.sortBy, sortOrder: params.sortOrder ?? "desc" }
      : resolveFeedSort(params?.sortMode || params?.sort)),
    limit: params?.unit ?? 40,
    range: params?.range,
    category: params?.category,
    address: params?.address,
    page: (params?.page ?? 0) + 1, // /feed uses 1-indexed pages
    postType: resolveFeedPostType(params?.postType),
    minter: params?.minter,
    owner: params?.owner,
    isPPV: params?.isPPV,
    hasBounty: params?.hasBounty,
    isLocked: params?.isLocked,
  };

  const query = objectToGetParams(removeUndefined(baseParams));
  const url = `/feed${query}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    // Expected shape: { result: [] } but handle array fallback
    if (Array.isArray(res)) return { result: res } as GetNFTsResponse;
    if (res?.result && Array.isArray(res.result)) return res as GetNFTsResponse;
    // Fallback: attempt common keys
    if (Array.isArray(res?.data)) return { result: res.data };
    return { result: [] };
  } catch (e) {
    console.error("[NFTService] getNFTs error", e);
    throw e;
  }
}

export interface SuggestedVideosParams {
  page?: number;
  limit?: number;
}

export interface SuggestedVideosResponse {
  status: boolean;
  result: GetNFTsResult[];
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export async function getSuggestedVideos(
  tokenId: number | string,
  params?: SuggestedVideosParams,
): Promise<SuggestedVideosResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  const query = objectToGetParams(
    removeUndefined({
      page: params?.page ?? 1,
      limit: params?.limit ?? 20,
    }),
  );
  const url = `/suggested/${tokenId}${query}`;
  try {
    const res = await apiClient.get<SuggestedVideosResponse>(url, { isAuthRequired: true });
    if (res?.result && Array.isArray(res.result)) return res;
    if (Array.isArray(res)) return { status: true, result: res, pagination: { page: 1, limit: 20, totalCount: 0, totalPages: 1, hasMore: false } };
    return { status: true, result: [], pagination: { page: 1, limit: 20, totalCount: 0, totalPages: 1, hasMore: false } };
  } catch (e) {
    console.error('[NFTService] getSuggestedVideos error', e);
    throw e;
  }
}

export interface SingleNFTResponse { result: GetNFTsResult; [k: string]: any }

export async function getNFT(
  tokenId: number | string, 
  options?: {
    /** Public community shares can resolve an original while signed out. */
    allowAnonymous?: boolean;
    commentId?: number | string;
    /** Best-tipped comment ids, most first, max 5 — see GetCommentsParams. */
    topTipped?: Array<number | string>;
  }
): Promise<SingleNFTResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  const query: string[] = [];
  if (options?.commentId != null) {
    query.push(`commentId=${encodeURIComponent(String(options.commentId))}`);
  }
  if (options?.topTipped?.length) {
    query.push(`topTipped=${encodeURIComponent(options.topTipped.slice(0, 5).join(','))}`);
  }
  const url = `/nft_info/${tokenId}${query.length ? `?${query.join('&')}` : ''}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: !options?.allowAnonymous, timeoutMs: 8000 });
    // Normalize: ensure res.result exists and is object
    if (res?.result && !Array.isArray(res.result)) {
      rememberAuthor(res.result);
      return res as SingleNFTResponse;
    }
    if (res && !res.result) return { result: res } as SingleNFTResponse;
    throw new Error('Invalid single NFT response');
  } catch (e) {
    console.error('[NFTService] getNFT error', e);
    throw e;
  }
}

let __categoriesCache: { at: number; data: string[] } | null = null;
const DEFAULT_CATEGORIES_TTL = 10 * 60 * 1000; // 10 minutes

export async function getCategories(): Promise<string[]> {
  try {
    const res = await apiClient.get<any>('/get_categories', { isAuthRequired: false });
    const list = Array.isArray(res) ? res
      : Array.isArray(res?.result) ? res.result
      : Array.isArray(res?.data) ? res.data
      : [];
    return normalizeCategoryList(list as string[]);
  } catch (e) {
    console.error('[NFTService] getCategories error', e);
    return [];
  }
}

/**
 * Cached categories with TTL. Set `forceRefresh` to bypass cache.
 */
export async function getCategoriesCached(options?: { ttlMs?: number; forceRefresh?: boolean }): Promise<string[]> {
  const ttlMs = options?.ttlMs ?? DEFAULT_CATEGORIES_TTL;
  const now = Date.now();
  // Topics picked while signing up go first in every category list.
  await loadFeedInterests();
  if (!options?.forceRefresh && __categoriesCache && (now - __categoriesCache.at) < ttlMs) {
    return orderByInterests(__categoriesCache.data);
  }
  const data = await getCategories();
  // getCategories returns [] on any failure. Caching that would serve an empty
  // list to every caller for the whole TTL, so only a real list is kept.
  if (data.length > 0) __categoriesCache = { at: now, data };
  return orderByInterests(data);
}

/**
 * The category list already in memory, however old, or [] when none has
 * loaded yet. For a page's first frame: it draws its category row at once and
 * getCategoriesCached then corrects it, instead of the row arriving late and
 * pushing the page down.
 */
export function peekCategories(): string[] {
  return __categoriesCache ? orderByInterests(__categoriesCache.data) : [];
}

/**
 * Record a view for a tokenId.
 * Requires the user to be signed in; apiClient will attach auth headers.
 */
export async function recordView(tokenId: number | string): Promise<void> {
  if (tokenId == null) return;
  try {
    await apiClient.get(`/record-view/${encodeURIComponent(String(tokenId))}`, { isAuthRequired: true });
  } catch (e) {
    console.warn('[NFTService] recordView error', e);
  }
}

export interface VoteOnNFTInput {
  streamTokenId: number | string;
  vote: boolean; // true = like, false = dislike
  account?: string;
}

export async function voteOnNFT(input: VoteOnNFTInput): Promise<{ error?: string } | undefined> {
  const { streamTokenId, vote } = input || {} as VoteOnNFTInput;
  if (streamTokenId == null) return undefined;
  try {
    // Backend does `if (!vote) return 400` before parsing, so a real boolean
    // `false` gets rejected as "missing" -- vote must arrive as a non-empty
    // string. Backend then does vote.toString() === 'true' to decide like vs
    // dislike, so the stringified boolean round-trips correctly either way.
    const res = await apiClient.post<{ error?: string; weight?: number }>(
      '/request_vote',
      { streamTokenId: Number(streamTokenId), vote: String(vote) },
      { isAuthRequired: true }
    );
    rememberAppliedWeight(res?.weight);
    return res;
  } catch (e) {
    console.error('[NFTService] voteOnNFT error', e);
    throw e;
  }
}

export interface ReactToNFTInput {
  streamTokenId: number | string;
  reaction: PostReaction;
}

export interface ReactToNFTResponse {
  result?: boolean;
  action?: 'added' | 'removed' | 'changed';
  /** Polarity now in force: true = positive, false = negative, null = none. */
  currentVote?: boolean | null;
  reaction?: PostReaction;
  /** Reaction now in force — null when the request toggled it off. */
  currentReaction?: PostReaction | null;
  /** What the reaction counted for. */
  weight?: number;
  previousReaction?: PostReaction | null;
  error?: string;
}

/**
 * Cast one of the ten reactions on a post.
 *
 * The server toggles: sending the reaction the user already holds removes it,
 * and sending a different one swaps it (moving `totalVotes` only when the
 * polarity actually changed). `voteOnNFT` remains for plain like/dislike —
 * both write the same row.
 */
export async function reactToNFT(input: ReactToNFTInput): Promise<ReactToNFTResponse | undefined> {
  const { streamTokenId, reaction } = input || {} as ReactToNFTInput;
  if (streamTokenId == null || !reaction) return undefined;
  try {
    const res = await apiClient.post<ReactToNFTResponse>(
      '/request_reaction',
      { streamTokenId: Number(streamTokenId), reaction },
      { isAuthRequired: true }
    );
    rememberAppliedWeight(res?.weight);
    return res;
  } catch (e) {
    console.error('[NFTService] reactToNFT error', e);
    throw e;
  }
}

export interface PostReactionsResponse {
  result?: boolean;
  tokenId?: number;
  counts?: Record<PostReaction, number>;
  /** Every reaction, both polarities. */
  total?: number;
  topReaction?: PostReaction | null;
  myReaction?: PostReaction | null;
  error?: string;
}

/** Per-reaction breakdown for a post. */
export async function getPostReactions(tokenId: number | string): Promise<PostReactionsResponse | undefined> {
  if (tokenId == null) return undefined;
  try {
    return await apiClient.get<PostReactionsResponse>(
      `/post-reactions?tokenId=${encodeURIComponent(String(tokenId))}`
    );
  } catch (e) {
    console.warn('[NFTService] getPostReactions error', e);
    return undefined;
  }
}

export interface PostCommentInput {
  streamTokenId: number | string;
  content: string;
  commentId?: number | string; // when provided, this is a reply
}

export interface PostCommentResponse { result?: any; [k: string]: any }

/**
 * Post a comment or reply on a stream (NFT).
 * - For a new comment: postComment({ streamTokenId, content })
 * - For a reply: postComment({ streamTokenId, content, commentId })
 */
/**
 * Refusals from the comment endpoints arrive as `{result: false, error}` with
 * HTTP 200, so nothing threw and nothing read them: the optimistic comment
 * simply kept its temporary id and the author was told "Failed to post
 * comment" at best. Every reason the server gives — comments turned off, over
 * 500 characters, a link the scanner will not allow — is worth more than that.
 */
function assertCommentAccepted(response: any, fallback = _translateCopy("copy.33eb41334d12", { defaultValue: "Could not post comment" })): void {
  if (response && typeof response === 'object' && response.result === false) {
    // The author's reply controls refused this account
    // (dehub-stream-backend src/reaction/reply-policy) — said in the reader's
    // language rather than the server's English sentence.
    if (response.code === 'REPLY_NOT_ALLOWED') throw new Error(i18n.t('replyPolicy.refused'));
    throw new Error(response.error || fallback);
  }
}

export async function postComment(input: PostCommentInput): Promise<PostCommentResponse> {
  const { streamTokenId, content, commentId } = input || ({} as PostCommentInput);
  if (streamTokenId == null) throw new Error('streamTokenId required');
  if (!content || !String(content).trim()) throw new Error('content required');

  try {
    const body: Record<string, any> = {
      streamTokenId: Number(streamTokenId),
      content: String(content),
    };
    if (commentId != null) body.commentId = Number(commentId);
    const res = await apiClient.post<PostCommentResponse>(
      '/request_comment',
      body,
      { isAuthRequired: true }
    );
    assertCommentAccepted(res);
    markPostCommented(streamTokenId);
    return res;
  } catch (e) {
    console.error('[NFTService] postComment error', e);
    throw e;
  }
}

// Fetch comments for a tokenId (paginated)
export interface GetCommentsParams {
  page?: number;
  unit?: number;
  skip?: number;
  limit?: number;
  address?: string; // viewer address for isLiked field
  commentId?: number | string; // highlight specific comment (for sharing)
  /**
   * The comments this post's readers have tipped the most, best first, max 5.
   *
   * The API cannot work this out — a comment tip is a Supabase `tip_records`
   * row written by whichever client confirmed the transaction — so the client
   * hands over the ids it has already fetched and the server floats them onto
   * page 0. Without it a heavily tipped comment deep in a long thread would
   * stay there.
   */
  topTipped?: Array<number | string>;
}

export interface CommentUser {
  address?: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  followers?: number;
  followings?: number;
  sentTips?: number;
  receivedTips?: number;
  createdAt?: string;
  /** Staked DHB, for the badge beside the name. */
  badgeBalance?: number;
  /** The tier this holder grandfathered, when the account row carries one. */
  badgeLock?: { tier: string; requirement: number } | null;
  /** They asked for their badge and balance not to be shown. */
  hideBadgeAndBalance?: boolean;
}

export interface Comment {
  id: number;
  address?: string;
  content: string;
  imageUrl?: string;
  /**
   * Every photo the comment was sent with, when it was more than one
   * (imageUrl is the first). Drawn as one grid instead of a stack of rows.
   */
  photoUrls?: string[];
  gifUrl?: string;
  audioUrl?: string;
  audioDuration?: number;
  /** A video clip attached with the paperclip. */
  videoUrl?: string;
  createdAt: string;
  parentId?: number;
  replyIds?: number[];
  /** Where the post's creator placed this part of their own thread (Reorder). */
  threadPos?: number;
  likeCount: number;
  isLiked?: boolean;
  dislikeCount?: number;
  isDisliked?: boolean;
  /**
   * Which of the ten reactions the viewer holds on this comment.
   * `isLiked`/`isDisliked` are its POLARITY, exactly as on a post — a comment
   * somebody loved is still a comment they liked, and every count beside it
   * still means what it meant before reactions existed.
   */
  myReaction?: PostReaction | null;
  /** Per-reaction totals, for the tray on the comment's thumb. */
  reactionCounts?: Partial<Record<PostReaction, number>> | null;
  /**
   * Times this comment has scrolled into a reader's viewport.
   *
   * A plain counter on the comment row. It has no denormalised sum and no
   * per-viewer ledger behind it, unlike a post's view count, so it is an
   * impression figure and reads a little high by comparison.
   */
  views?: number;
  /**
   * The post's creator pinned this comment to the top of the thread.
   *
   * Theirs alone, free, one per post and with no expiry — not the paid Comment
   * Anchor, which belongs to the comment's own author and lasts fifteen
   * minutes. The API sorts a pinned comment above an anchored one, and both
   * above the tipped ones.
   */
  isPinned?: boolean;
  /**
   * The post's creator hid this reply. Only ever sent to the reply's writer
   * and the creator; everyone else never gets the row.
   */
  hiddenByCreator?: boolean;
  /**
   * A top-level comment the post's creator has replied to somewhere in its
   * thread. The API sorts these under the pinned, anchored and tipped comments
   * and puts the creator's reply on the same page. Absent otherwise.
   */
  creatorReplied?: boolean;
  /**
   * A top-level comment written by somebody the post tags, or one they replied
   * in. The API puts these first, under the creator's own thread, whatever the
   * sort. Absent otherwise.
   */
  taggedReplied?: boolean;
  /** Written by somebody the post tags (an @mention or a photo tag). */
  byTagged?: boolean;
  notFound?: boolean;
  user?: CommentUser;
  /** Set on a message that came with a tip; it leads the post's tip wall. */
  tip?: CommentTip;
}

export interface CommentTip {
  amount: number;
  symbol: string;
  chainId?: number;
  txHash?: string;
  /** The tip in DHB, so tips in different tokens rank together. */
  value?: number;
}

export interface GetCommentsResult {
  items: Comment[];
  totalCount: number;
  skip: number;
  limit: number;
  hasMore: boolean;
}

export interface GetCommentsResponse { result: GetCommentsResult; [k: string]: any }

export async function getCommentsForToken(
  tokenId: number | string,
  params?: GetCommentsParams
): Promise<GetCommentsResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  const base = `/nft/${encodeURIComponent(String(tokenId))}/comments`;
  const q = objectToGetParams(removeUndefined({
    page: params?.page,
    unit: params?.unit,
    skip: params?.skip,
    limit: params?.limit,
    address: params?.address,
    commentId: params?.commentId,
    topTipped: params?.topTipped?.length
      ? params.topTipped.slice(0, 5).join(',')
      : undefined,
  }));
  const url = `${base}${q}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true, timeoutMs: 8000 });
    const comments = Array.isArray(res) ? res : res?.result?.items;
    if (Array.isArray(comments)) rememberPeople(comments.map((comment) => comment?.user && { address: comment.address, ...comment.user }));
    if (res?.result) return res as GetCommentsResponse;
    // Fallback normalization
    if (Array.isArray(res)) {
      return { result: { items: res, totalCount: res.length, skip: 0, limit: res.length, hasMore: false } };
    }
    return { result: { items: [], totalCount: 0, skip: 0, limit: params?.limit ?? params?.unit ?? 20, hasMore: false } };
  } catch (e) {
    console.error('[NFTService] getCommentsForToken error', e);
    throw e;
  }
}

export const TIP_MESSAGE_MAX_LENGTH = 280;

export interface TipMessageResult {
  result: boolean;
  error?: string;
  messageId?: string;
  status?: 'pending' | 'confirming' | 'posted' | 'private' | 'refused';
  commentId?: string;
}

/**
 * Write the message before the tip goes out. The server posts it only once
 * the tip confirms, and refuses up front when the comment couldn't post.
 */
export async function registerTipMessage(input: {
  tokenId: number | string;
  amount: number;
  content: string;
  isPrivate?: boolean;
}): Promise<TipMessageResult> {
  return apiClient.post<TipMessageResult>('/tip_message', {
    streamTokenId: input.tokenId,
    amount: input.amount,
    content: input.content,
    isPrivate: !!input.isPrivate,
    platform: 'app',
  }, { isAuthRequired: true });
}

export async function bindTipMessage(messageId: string, txHash: string): Promise<TipMessageResult> {
  return apiClient.post<TipMessageResult>('/tip_message', { messageId, txHash }, { isAuthRequired: true });
}

/** The tip never went out: drop the waiting message. */
export async function cancelTipMessage(messageId: string): Promise<TipMessageResult> {
  return apiClient.post<TipMessageResult>('/tip_message', { messageId, cancel: true }, { isAuthRequired: true });
}

/** Messages that came with a tip, biggest first. */
export async function getTipWall(tokenId: number | string, address?: string): Promise<Comment[]> {
  const q = objectToGetParams(removeUndefined({ address }));
  const res = await apiClient.get<{ result?: Comment[] }>(
    `/nft/${encodeURIComponent(String(tokenId))}/tip_wall${q}`,
    { isAuthRequired: true },
  );
  return Array.isArray(res?.result) ? res.result : [];
}

export interface GetCommentRepliesParams {
  skip?: number;
  limit?: number;
  address?: string; // viewer address for isLiked field
}

export interface GetCommentRepliesResponse {
  result: {
    items: Comment[];
    totalCount: number;
    skip: number;
    limit: number;
    hasMore: boolean;
  };
}

export async function getCommentReplies(
  commentId: number | string,
  params?: GetCommentRepliesParams
): Promise<GetCommentRepliesResponse> {
  if (commentId == null) throw new Error('commentId required');
  const base = `/comment/${encodeURIComponent(String(commentId))}/replies`;
  const q = objectToGetParams(removeUndefined({
    skip: params?.skip,
    limit: params?.limit,
    address: params?.address,
  }));
  const url = `${base}${q}`;
  try {
    const res = await apiClient.get<any>(url, { isAuthRequired: true });
    if (res?.result) return res as GetCommentRepliesResponse;
    // Fallback normalization
    if (Array.isArray(res)) {
      return { result: { items: res, totalCount: res.length, skip: 0, limit: res.length, hasMore: false } };
    }
    return { result: { items: [], totalCount: 0, skip: 0, limit: params?.limit ?? 20, hasMore: false } };
  } catch (e) {
    console.error('[NFTService] getCommentReplies error', e);
    throw e;
  }
}

// Like/unlike a comment (toggleable)
export interface LikeCommentInput {
  commentId: number | string;
}

export interface LikeCommentResult {
  result: boolean;
  liked: boolean;
  likes: number;
}

export async function likeComment(input: LikeCommentInput): Promise<LikeCommentResult> {
  const { commentId } = input;
  if (commentId == null) throw new Error('commentId required');
  try {
    const res = await apiClient.post<LikeCommentResult>(
      '/like_comment',
      { commentId: Number(commentId) },
      { isAuthRequired: true }
    );
    return res;
  } catch (e) {
    console.error('[NFTService] likeComment error', e);
    throw e;
  }
}

// Dislike/undislike a comment (toggleable)
export interface DislikeCommentInput {
  commentId: number | string;
}

export interface DislikeCommentResult {
  result: boolean;
  disliked: boolean;
  dislikes: number;
}

export async function recordCommentViews(commentIds: number[]): Promise<{ result: boolean; updated: number }> {
  return apiClient.post('/comment_views', { commentIds });
}

export async function getPpvSalesCount(tokenId: number | string): Promise<{ result: boolean; tokenId: number; salesCount: number }> {
  return apiClient.get(`/ppv-sales-count`, { params: { tokenId: Number(tokenId) } });
}

export async function dislikeComment(input: DislikeCommentInput): Promise<DislikeCommentResult> {
  const { commentId } = input;
  if (commentId == null) throw new Error('commentId required');
  try {
    const res = await apiClient.post<DislikeCommentResult>(
      '/dislike_comment',
      { commentId: Number(commentId) },
      { isAuthRequired: true }
    );
    return res;
  } catch (e) {
    console.error('[NFTService] dislikeComment error', e);
    throw e;
  }
}

/** What /react_comment answers with — enough to settle a row without refetching. */
export interface ReactCommentResult {
  result?: boolean;
  action?: 'added' | 'removed' | 'changed';
  currentReaction: PostReaction | null;
  previousReaction?: PostReaction | null;
  liked: boolean;
  disliked: boolean;
  likes: number;
  dislikes: number;
  reactionCounts?: Partial<Record<PostReaction, number>>;
}

/**
 * Cast one of the ten reactions on a comment or reply.
 *
 * The comment-level twin of requestReaction, and the endpoint likeComment and
 * dislikeComment are wrappers on server-side. Same toggle contract: sending
 * the reaction you already hold removes it, a different one swaps it, and
 * likes/dislikes only move when the polarity changed.
 */
export async function reactComment(input: {
  commentId: number | string;
  reaction: PostReaction;
}): Promise<ReactCommentResult> {
  const { commentId, reaction } = input;
  if (commentId == null) throw new Error('commentId required');
  try {
    return await apiClient.post<ReactCommentResult>(
      '/react_comment',
      { commentId: Number(commentId), reaction },
      { isAuthRequired: true }
    );
  } catch (e) {
    console.error('[NFTService] reactComment error', e);
    throw e;
  }
}

// Who liked a comment — author-only, the comment-level sibling of
// getPostLikers. Comments only carry plain likes, so no reaction grouping.
export interface CommentLiker {
  address: string;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
  /** Staked DHB and grandfathered tier — the badge beside the name. */
  badgeBalance?: number;
  badgeLock?: { tier: string; requirement: number } | null;
  hideBadgeAndBalance?: boolean;
}

export interface CommentLikersResponse {
  result: boolean;
  /** False for everyone but the comment's author — `data` is then empty by
   *  design, not because nobody liked it. Same contract as post likers. */
  canViewLikers: boolean;
  anonymousBadgeHolderCount?: number;
  data: CommentLiker[];
  pagination?: { page: number; limit: number; totalCount: number; hasMore: boolean };
}

export async function getCommentLikers(params: {
  commentId: string | number;
  page?: number;
  limit?: number;
}): Promise<CommentLikersResponse> {
  const { commentId, page = 0, limit = 50 } = params;
  const query = objectToGetParams(
    removeUndefined({ commentId: String(commentId), page, limit }),
  );
  const res = await apiClient.get<CommentLikersResponse>(`/comment-likers${query}`, {
    isAuthRequired: true,
  });
  rememberPeople(res?.data);
  return res;
}

// Edit a comment
export interface EditCommentInput {
  commentId: number | string;
  content: string;
}

export interface EditCommentResult {
  result: boolean;
  commentId: number;
  content: string;
  edited: boolean;
}

export async function editComment(input: EditCommentInput): Promise<EditCommentResult> {
  const { commentId, content } = input;
  if (commentId == null) throw new Error('commentId required');
  if (!content?.trim()) throw new Error('content required');
  try {
    const url = `/edit_comment?commentId=${encodeURIComponent(String(commentId))}&content=${encodeURIComponent(content)}`;
    const res = await apiClient.post<EditCommentResult>(url, {}, { isAuthRequired: true });
    return res;
  } catch (e) {
    console.error('[NFTService] editComment error', e);
    throw e;
  }
}

// Delete a comment
export interface DeleteCommentInput {
  commentId: number | string;
}

export interface DeleteCommentResult {
  result: boolean;
  commentId: number;
  deletedCount: number;
}

export async function deleteComment(input: DeleteCommentInput): Promise<DeleteCommentResult> {
  const { commentId } = input;
  if (commentId == null) throw new Error('commentId required');
  try {
    const res = await apiClient.delete<DeleteCommentResult>(
      `/delete_comment?commentId=${encodeURIComponent(String(Number(commentId)))}`,
      { isAuthRequired: true }
    );
    return res;
  } catch (e) {
    console.error('[NFTService] deleteComment error', e);
    throw e;
  }
}

/** Take down somebody else's comment and its replies. Moderators only, checked on the server. */
export async function modDeleteComment(commentId: number | string): Promise<DeleteCommentResult> {
  return apiClient.delete<DeleteCommentResult>(`/mod-content/comment/${Number(commentId)}`, { isAuthRequired: true });
}

// Pin a comment to the top of a post
export interface PinCommentResult {
  result: boolean;
  commentId: number;
  tokenId: number;
  /** Whether the comment is pinned AFTER the call — this is a toggle. */
  pinned: boolean;
}

/**
 * Toggle the creator's pin on a top-level comment.
 *
 * The post's creator only; the server refuses everyone else, the comment's own
 * author included. Pinning a second comment moves the pin off the first.
 */
export async function pinComment(commentId: number | string): Promise<PinCommentResult> {
  if (commentId == null) throw new Error('commentId required');
  try {
    return await apiClient.post<PinCommentResult>(
      '/pin_comment',
      { commentId: Number(commentId) },
      { isAuthRequired: true }
    );
  } catch (e) {
    console.error('[NFTService] pinComment error', e);
    throw e;
  }
}

/**
 * Hide somebody's reply on your own post, or bring it back (toggle). The
 * post's creator only. Hidden replies are gone for everyone but their writer
 * (who is not told) and the creator (who sees them faded, to undo).
 */
export async function hideReply(commentId: number | string): Promise<{ result: boolean; commentId: number; tokenId: number; hidden: boolean }> {
  return apiClient.post<{ result: boolean; commentId: number; tokenId: number; hidden: boolean }>(
    '/hide_reply',
    { commentId: Number(commentId) },
    { isAuthRequired: true }
  );
}

/**
 * Save the order of the parts of your own thread (your top-level comments on
 * your own post), first to last. The post's creator only.
 */
export async function setThreadOrder(tokenId: number | string, ids: (number | string)[]): Promise<{ result: boolean }> {
  return apiClient.post<{ result: boolean }>(
    '/thread_order',
    { tokenId: Number(tokenId), ids: ids.map(String) },
    { isAuthRequired: true }
  );
}

// Post a comment with an image attachment (multipart/form-data)
export interface PostImageCommentInput {
  streamTokenId: number | string;
  fileUri: string;
  fileName?: string;
  mimeType?: string;
  content?: string;
  commentId?: number | string;
}

export interface PostImageCommentResponse {
  result: boolean;
  commentId: number;
}

export async function postImageComment(input: PostImageCommentInput): Promise<PostImageCommentResponse> {
  const { streamTokenId, fileUri, fileName, mimeType, content, commentId } = input;
  if (streamTokenId == null) throw new Error('streamTokenId required');
  if (!fileUri) throw new Error('fileUri required');

  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    name: fileName || `comment_image_${Date.now()}.jpg`,
    type: mimeType || 'image/jpeg',
  } as any);

  const qs = new URLSearchParams();
  qs.set('streamTokenId', String(streamTokenId));
  if (content?.trim()) qs.set('content', content.trim());
  if (commentId != null) qs.set('commentId', String(commentId));

  try {
    const res = await apiClient.post<PostImageCommentResponse>(
      `/comment_image?${qs.toString()}`,
      formData,
      { isAuthRequired: true }
    );
    assertCommentAccepted(res);
    markPostCommented(streamTokenId);
    return res;
  } catch (e) {
    console.error('[NFTService] postImageComment error', e);
    throw e;
  }
}

// Post a comment with a video clip or an audio file (/comment_media).
export async function postMediaComment(input: {
  streamTokenId: number | string;
  fileUri: string;
  fileName?: string;
  mimeType: string;
  content?: string;
  commentId?: number | string;
}): Promise<PostImageCommentResponse & { videoUrl?: string; audioUrl?: string; audioDuration?: number }> {
  const { streamTokenId, fileUri, fileName, mimeType, content, commentId } = input;
  if (streamTokenId == null) throw new Error('streamTokenId required');
  if (!fileUri) throw new Error('fileUri required');

  const ext = mimeType.startsWith('video/') ? 'mp4' : 'mp3';
  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    name: fileName || `comment_media_${Date.now()}.${ext}`,
    type: mimeType,
  } as any);

  const qs = new URLSearchParams();
  qs.set('streamTokenId', String(streamTokenId));
  if (content?.trim()) qs.set('content', content.trim());
  if (commentId != null) qs.set('commentId', String(commentId));

  const res = await apiClient.post<PostImageCommentResponse & { videoUrl?: string; audioUrl?: string; audioDuration?: number }>(
    `/comment_media?${qs.toString()}`,
    formData,
    // A 50 MB clip on a phone connection needs longer than a photo.
    { isAuthRequired: true, timeoutMs: 5 * 60_000 }
  );
  assertCommentAccepted(res);
  markPostCommented(streamTokenId);
  return res;
}

// Post a comment with a GIF URL (Giphy / Tenor)
export interface PostGifCommentInput {
  streamTokenId: number | string;
  gifUrl: string;
  content?: string;
  commentId?: number | string;
}

export interface PostGifCommentResponse {
  result: boolean;
  commentId: number;
}

export async function postGifComment(input: PostGifCommentInput): Promise<PostGifCommentResponse> {
  const { streamTokenId, gifUrl, content, commentId } = input;
  if (streamTokenId == null) throw new Error('streamTokenId required');
  if (!gifUrl) throw new Error('gifUrl required');

  try {
    const res = await apiClient.post<PostGifCommentResponse>(
      '/comment_gif',
      {
        streamTokenId: Number(streamTokenId),
        gifUrl,
        ...(content?.trim() ? { content: content.trim() } : {}),
        ...(commentId != null ? { commentId: Number(commentId) } : {}),
      },
      { isAuthRequired: true }
    );
    assertCommentAccepted(res);
    markPostCommented(streamTokenId);
    return res;
  } catch (e) {
    console.error('[NFTService] postGifComment error', e);
    throw e;
  }
}

// Post a voice note comment (multipart/form-data, max 30s)
export interface PostAudioCommentInput {
  streamTokenId: number | string;
  fileUri: string;
  fileName?: string;
  mimeType?: string;
  content?: string;
  commentId?: number | string;
}

export interface PostAudioCommentResponse {
  result: boolean;
  commentId: number;
  audioUrl: string;
  audioDuration: number;
}

export async function postAudioComment(input: PostAudioCommentInput): Promise<PostAudioCommentResponse> {
  const { streamTokenId, fileUri, fileName, mimeType, content, commentId } = input;
  if (streamTokenId == null) throw new Error('streamTokenId required');
  if (!fileUri) throw new Error('fileUri required');

  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    name: fileName || `voice_note_${Date.now()}.m4a`,
    type: mimeType || 'audio/m4a',
  } as any);

  const qs = new URLSearchParams();
  qs.set('streamTokenId', String(streamTokenId));
  if (content?.trim()) qs.set('content', content.trim());
  if (commentId != null) qs.set('commentId', String(commentId));

  try {
    const res = await apiClient.post<PostAudioCommentResponse>(
      `/comment_audio?${qs.toString()}`,
      formData,
      { isAuthRequired: true }
    );
    assertCommentAccepted(res);
    markPostCommented(streamTokenId);
    return res;
  } catch (e) {
    console.error('[NFTService] postAudioComment error', e);
    throw e;
  }
}

export interface BountySignature {
  v: number;
  r: string;
  s: string;
  signature?: string;
  deadline?: number;
}

export interface ClaimBountyResponse {
  error?: boolean | string;
  result: {
    viewer?: BountySignature;
    commentor?: BountySignature;
    viewer_claimed?: boolean;
    commentor_claimed?: boolean;
  };
  claimed?: {
    viewer?: boolean;
    commentor?: boolean;
  };
}

/**
 * Check eligibility and get signature for bounty claim
 * Returns signatures for eligible bounty types (viewer/commentor)
 */
export async function getClaimBountySignature(tokenId: number | string): Promise<ClaimBountyResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  try {
    const url = `/claim-bounty?tokenId=${encodeURIComponent(String(tokenId))}`;
    const res = await apiClient.get<ClaimBountyResponse>(url, { isAuthRequired: true });
    return res;
  } catch (e) {
    console.error('[NFTService] getClaimBountySignature error', e);
    throw e;
  }
}

export interface MintNftResponse {
  r: string;
  s: string;
  v: number;
  createdTokenId: number;
  timestamp: number;
  /** URI suffix to mint — carries the post's text and its hash on chain. */
  uri?: string;
  error: boolean;
  msg?: string;
  [k: string]: any;
}

/**
 * Remove irrelevant or unset fields from streamInfo before sending to backend
 */
// filteredStreamInfo moved to libs/validators.util.ts

/**
 * Upload & Mint endpoint. Expects multipart FormData with:
 * - name, description, postType, category (stringified array or comma-separated)
 * - files: video and thumbnail appended under the same key 'files'
 * - streamInfo: JSON string of filteredStreamInfo
 */
export async function minNft(data: FormData): Promise<MintNftResponse> {
  try {
    const res = await apiClient.post<MintNftResponse>(`/user_mint`, data, { isAuthRequired: true });
    const raw = (res as any)?.data ?? res;
    return (raw as any)?.result ?? raw;
  } catch (e) {
    console.error('[NFTService] minNft error', e);
    throw e;
  }
}

export interface MintFeeQuoteResponse {
  chainId: number;
  amount: number;
  symbol: string;
  tokenAddress: string;
  recipient?: string;
  chargeable: boolean;
  decimals: number;
  isNative: boolean;
  ttlSeconds: number;
  /** What the creator pays, in USD. */
  retailUsd?: number;
  /** Gas for one mint, in USD and in the chain's gas token. */
  gasCostUsd?: number;
  gasCost?: number;
  gasSymbol?: string;
  /** The wallet pays the network fee itself, and nothing goes to Riftn: `amount` is that fee. */
  ownGas?: boolean;
}

/** On a network Riftn does not cover, the only cost is the wallet's own network fee. */
function asOwnGas(quote: MintFeeQuoteResponse): MintFeeQuoteResponse {
  if (!paysOwnGas(quote.chainId)) return quote;
  return {
    ...quote, ownGas: true, chargeable: false, recipient: undefined, isNative: true, decimals: 18,
    amount: quote.gasCost ?? 0, symbol: quote.gasSymbol ?? quote.symbol,
  };
}

/**
 * What minting one post costs on `chainId`, in the token it is paid in.
 *
 * Quoted server-side and never computed here — the fee tracks live gas, so a
 * second cost table in the app would be wrong within the hour. Returns null
 * rather than throwing: a missing quote must degrade to "mint without
 * charging", never to a blocked post.
 */
export async function getMintFee(chainId: number): Promise<MintFeeQuoteResponse | null> {
  try {
    const res = await apiClient.get<any>(`/mint_fee?chainId=${chainId}`);
    const raw = (res as any)?.data ?? res;
    // The API answers { result: true, ...quote }. Unwrapping `result` only
    // when it is the quote itself; reading `.result` blindly gave `true` and
    // every quote came back null.
    const quote = raw && typeof (raw as any).result === "object" ? (raw as any).result : raw;
    return quote && typeof quote.amount === "number" ? asOwnGas({ ...quote, chainId }) : null;
  } catch (e) {
    console.warn("[NFTService] getMintFee failed", e);
    return null;
  }
}

export interface MintStorageQuote {
  chargeable: boolean;
  /** Whole tokens for the first year. */
  tokens: number;
  averageBytes: number;
  days: number;
  /** Whether the balance covers it. */
  enough: boolean;
}

/** This person's price for a minted live or video, from their own average over the last year. */
export async function getMintStorage(postType: string): Promise<MintStorageQuote | null> {
  try {
    const res = await apiClient.get<any>(`/mint_storage?postType=${postType}`, { isAuthRequired: true });
    const raw = (res as any)?.data ?? res;
    return raw && typeof raw.tokens === "number" ? (raw as MintStorageQuote) : null;
  } catch (e) {
    console.warn("[NFTService] getMintStorage failed", e);
    return null;
  }
}

export interface StorageBill {
  /** Whole tokens due for another year, 0 when nothing is. */
  tokens: number;
  posts: number;
  dueAt: string | null;
  /** New posts are paused until this is paid. */
  paused: boolean;
  premium: boolean;
  enough: boolean;
}

const storageBillOf = (res: any): StorageBill => res?.data ?? res;

export const getStorageBill = async (): Promise<StorageBill> =>
  storageBillOf(await apiClient.get("/mint_storage/bill", { isAuthRequired: true }));

export const payStorageBill = async (tokens: number): Promise<StorageBill> =>
  storageBillOf(await apiClient.post("/mint_storage/pay", { tokens }, { isAuthRequired: true }));

export interface NewPostResolution {
  tokenId: number;
  newPostId: number;
  /** True once the post minted — land on the post by tokenId either way. */
  minted: boolean;
}

/**
 * Resolve an off-chain post slug (dehub.io/newpost/<n>) to its post.
 *
 * The mapping survives minting, so a link shared while the post was off-chain
 * keeps working forever. Null on unknown slugs and transport failure alike.
 */
/** Resolve an article's readable link (dehub.io/app/post/<title-slug>) to its tokenId. */
export async function resolveArticleSlug(slug: string): Promise<{ tokenId: number; articleSlug: string } | null> {
  try {
    const res = await apiClient.get<any>(`/article/${encodeURIComponent(slug.toLowerCase())}`);
    const raw = (res as any)?.data ?? res;
    return raw && typeof raw.tokenId === "number" ? raw : null;
  } catch (e) {
    console.warn("[NFTService] resolveArticleSlug failed", e);
    return null;
  }
}

/** riftn.com/<handle>/<title>: that creator's post with the title. */
export async function resolveHandlePostLink(handle: string, slug: string): Promise<{ tokenId: number; articleSlug: string; handle: string | null } | null> {
  try {
    const res = await apiClient.get<any>(`/article/${encodeURIComponent(handle)}/${encodeURIComponent(slug.toLowerCase())}`);
    const raw = (res as any)?.data ?? res;
    return raw && typeof raw.tokenId === "number" ? raw : null;
  } catch (e) {
    console.warn("[NFTService] resolveHandlePostLink failed", e);
    return null;
  }
}

export async function resolveNewPost(n: number | string): Promise<NewPostResolution | null> {
  try {
    const res = await apiClient.get<any>(`/newpost/${encodeURIComponent(String(n))}`);
    const raw = (res as any)?.data ?? res;
    return raw && typeof raw.tokenId === "number" ? (raw as NewPostResolution) : null;
  } catch (e) {
    console.warn("[NFTService] resolveNewPost failed", e);
    return null;
  }
}

/**
 * Ask for a fresh mint signature for a post published off-chain.
 *
 * The post already has its token id, so the response carries the same
 * signature fields as minNft and feeds straight into the on-chain step.
 */
/** What the creator chose for a mint: copies and who earns on resales. */
export type EditionChoice = { supply?: number; royalties?: { address: string; bps: number }[]; /** The storage price shown in the mint sheet. */ storageTokens?: number };

export async function mintExistingPost(tokenId: number, chainId?: number, edition?: EditionChoice): Promise<MintNftResponse> {
  const res = await apiClient.post<MintNftResponse>(
    `/mint_existing`,
    {
      tokenId,
      ...(chainId ? { chainId } : {}),
      ...(edition?.storageTokens ? { storageTokens: String(edition.storageTokens) } : {}),
      ...(edition?.supply ? { supply: edition.supply } : {}),
      ...(edition?.royalties?.length ? { royalties: edition.royalties } : {}),
    },
    { isAuthRequired: true },
  );
  const raw = (res as any)?.data ?? res;
  // /mint_existing answers flat ({ result: true, r, s, v, timestamp, ... }),
  // unlike /user_mint which nests the signature under `result`. Unwrapping a
  // `true` here threw away the signature, so every late mint failed with
  // "Mint signature payload missing".
  const inner = (raw as any)?.result;
  return (inner && typeof inner === "object" ? inner : raw) as MintNftResponse;
}

/**
 * Tell the backend to stop expecting a mint for this post.
 *
 * A post is live at status 'signed' the moment it is published, and the
 * backend's expiry sweep marks any 'signed' token older than three minutes
 * failed unless it is flagged deliberately off-chain. A mint that stalls in
 * the upload queue would otherwise cost the creator the post, not just the
 * mint.
 *
 * Best-effort: the post is already published, and there is nothing useful to
 * say to the creator about a failure here.
 */
export async function keepPostOffChain(tokenId: number): Promise<boolean> {
  try {
    await apiClient.post(`/keep_offchain`, { tokenId }, { isAuthRequired: true });
    return true;
  } catch (e) {
    console.warn("[NFTService] keepPostOffChain failed", e);
    return false;
  }
}

/**
 * One row of a post's Shop board.
 *
 * Affiliate links are allowed and expected here — that is what the board is
 * for. The server refuses anything that is not http(s), plus known-bad and
 * DeHub-lookalike hosts, so a label is safe to render as a tappable row.
 */
export interface ShopLink {
  label: string;
  url: string;
}

export interface ShopLinkAllowance {
  /** How many links this account may publish, badge tier included. */
  allowance: number;
  /** What everybody gets before any badge. */
  base: number;
  /** The top of the ladder, for "3 of 4" style copy. */
  max: number;
  /** The tier the allowance was sized by, or null for no badge. */
  tier: string | null;
}

/** What a badgeless creator gets, and the fallback when the ask fails. */
export const SHOP_LINK_BASE_ALLOWANCE = 3;

/**
 * How many Shop links the signed-in creator may publish.
 * GET /api/shop-links/allowance
 *
 * Asked rather than derived. The client's own badge resolution deliberately
 * over-reports a tier so a badge does not vanish mid-stake, and the ladder
 * scales with the DHB price — computing it here would offer a slot the mint is
 * about to refuse.
 *
 * Degrades to the base three rather than throwing: a failed lookup must not
 * cost somebody the links everybody gets.
 */
export async function getShopLinkAllowance(): Promise<ShopLinkAllowance> {
  const fallback: ShopLinkAllowance = {
    allowance: SHOP_LINK_BASE_ALLOWANCE,
    base: SHOP_LINK_BASE_ALLOWANCE,
    max: SHOP_LINK_BASE_ALLOWANCE,
    tier: null,
  };
  try {
    const res = await apiClient.get<any>(`/shop-links/allowance`, { isAuthRequired: true });
    const body = (res as any)?.data ?? res;
    if (!body || typeof body.allowance !== 'number') return fallback;
    return {
      allowance: Math.max(SHOP_LINK_BASE_ALLOWANCE, body.allowance),
      base: typeof body.base === 'number' ? body.base : SHOP_LINK_BASE_ALLOWANCE,
      max: typeof body.max === 'number' ? body.max : body.allowance,
      tier: typeof body.tier === 'string' ? body.tier : null,
    };
  } catch {
    return fallback;
  }
}

export interface EditPostInput {
  name?: string;
  description?: string;
  /** Replace the post's alt text, one per piece of media in display order. `[]` clears it. */
  mediaDescriptions?: string[];
  /** The comic's border preset. `''` goes back to the theme's foil. */
  comicBorder?: string;
  /** `'comic'` shows a photo post as collector cards; `''` back to the carousel. */
  layout?: "comic" | "";
  /** Replace the content warning. `''` takes it off. */
  spoilerText?: string;
  /** Who may quote it from now on. Quotes already made stay. */
  quotePolicy?: 'public' | 'followers' | 'nobody';
  /** Who may reply from now on. Replies already made stay. */
  replyPolicy?: 'public' | 'followers' | 'following' | 'mentioned';
  /** How others may reuse it from now on. 'all-rights-reserved' takes a Creative Commons license off. */
  license?: string;
  // Opens a followers-only or mentioned-only post up to everyone. Only 'public' is accepted.
  visibility?: 'public';
  articleBody?: string;
  category?: string[];
  /** true turns replies off. Existing comments stay readable — only new ones
   *  are refused, server-side — so re-enabling restores the thread intact. */
  commentsDisabled?: boolean;
  /**
   * Re-rate a published post. 'mature' takes it off the public feeds and
   * leaves it on the profile, the Following feed and its own link; 'safe' puts
   * it back. Refused with 403 once a moderator has rated the post.
   */
  contentRating?: 'safe' | 'mature';
  /**
   * Mark or unmark a published post as made for children. Refused with 403
   * once a moderator has ruled on it, same as the rating above.
   *
   * Sent as a plain boolean in both directions — taking the mark off is a real
   * edit, not an absence.
   */
  forKids?: boolean;
  /**
   * Replace the Shop board. `[]` clears it, which is how the toggle is turned
   * off after publishing.
   *
   * Re-sized against what the editor holds now: somebody who unstaked keeps
   * the board already on the post but cannot save a longer one.
   */
  shopLinks?: ShopLink[];
}

export interface EditPostResponse {
  result: boolean;
  data?: { tokenId: number; name?: string; description?: string; category?: string[]; contentRating?: string; forKids?: boolean; shopLinks?: ShopLink[] };
}

/**
 * Edit the title, description, and/or categories of your own post.
 * PATCH /api/nft/{tokenId}
 */
export async function editPost(tokenId: number | string, input: EditPostInput): Promise<EditPostResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  try {
    const res = await apiClient.patch<EditPostResponse>(`/nft/${encodeURIComponent(String(tokenId))}`, input, { isAuthRequired: true });
    return res;
  } catch (e) {
    console.error('[NFTService] editPost error', e);
    throw e;
  }
}

/**
 * Take your post back out of somebody else's quote. Only the quoted post's
 * author may; the quote stays up and its embed of your post reads as removed.
 */
export async function revokeQuote(quoteTokenId: number | string): Promise<{ result: boolean }> {
  return apiClient.post<{ result: boolean }>(`/quotes/${encodeURIComponent(String(quoteTokenId))}/revoke`, {}, { isAuthRequired: true });
}

export function getPostImageAllowance(tokenId: number | string) {
  return apiClient.get<{ imageLimit: number }>(`/nft/${encodeURIComponent(String(tokenId))}/image-allowance`);
}

export async function addPostImages(tokenId: number | string, images: ReplaceVideoFile[]): Promise<string[]> {
  const formData = new FormData();
  images.forEach(image => formData.append('images', { uri: image.uri, name: image.name || 'image.jpg', type: image.type || 'image/jpeg' } as any));
  // The uploader already hands back the answer's `data`.
  const response = await xhrUploadFormData<{ imageUrls?: string[] }>({
    endpoint: `/nft/${encodeURIComponent(String(tokenId))}/images`, formData,
  });
  if (!Array.isArray(response?.imageUrls)) throw new Error(_translateCopy("copy.0b6b539f3e91", { defaultValue: "Could not add those images" }));
  return response.imageUrls;
}

export async function replacePostImage(tokenId: number | string, index: number, image: ReplaceVideoFile): Promise<string[]> {
  const formData = new FormData();
  formData.append('image', { uri: image.uri, name: image.name || 'replacement.jpg', type: image.type || 'image/jpeg' } as any);
  // The uploader already hands back the answer's `data`.
  const response = await xhrUploadFormData<{ imageUrls?: string[] }>({
    endpoint: `/nft/${encodeURIComponent(String(tokenId))}/images/${index}`, formData,
  });
  if (!Array.isArray(response?.imageUrls)) throw new Error(_translateCopy("copy.4d8a0bff64c5", { defaultValue: "Could not replace that image" }));
  return response.imageUrls;
}

/** Swap the cover on a video or short. Saves immediately; returns the stored path. */
export async function replaceVideoCover(tokenId: number | string, image: ReplaceVideoFile): Promise<string> {
  const formData = new FormData();
  formData.append('thumbnail', { uri: image.uri, name: image.name || 'cover.jpg', type: image.type || 'image/jpeg' } as any);
  // The uploader already hands back the answer's `data`; a refusal throws there.
  const response = await xhrUploadFormData<{ imageUrl?: string }>({
    endpoint: `/nft/${encodeURIComponent(String(tokenId))}/thumbnail`, formData,
  });
  if (!response?.imageUrl) throw new Error(_translateCopy("copy.787bcf985c06", { defaultValue: "Could not change the cover" }));
  return response.imageUrl;
}

export interface ReplaceVideoFile {
  uri: string;
  name?: string;
  type?: string;
}

export interface ReplaceVideoResponse {
  result?: boolean;
  message?: string;
  tokenId?: number;
  transcodingStatus?: string;
}

/**
 * Swap the file behind a post, keeping the post.
 * POST /api/nft/{tokenId}/video
 *
 * The server transcodes the replacement into the same storage key, so the URL,
 * the views, the comments and every link already shared survive — which is the
 * whole point, and also why a viewer who already downloaded the old file keeps
 * it in their own cache for a while.
 *
 * Creator only, and a video mimetype only. Goes through the XHR uploader
 * rather than apiClient: a video is far too big for the JSON path, and this is
 * the one that reports progress and can be cancelled.
 */
export async function replaceVideoFile(
  tokenId: number | string,
  video: ReplaceVideoFile,
  options: {
    thumbnail?: ReplaceVideoFile | null;
    onProgress?: (fraction: number) => void;
    abortRef?: { current: boolean };
  } = {},
): Promise<ReplaceVideoResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  if (!video?.uri) throw new Error('video file required');

  // Sent in resumable chunks like a new post's video, so a replacement has the
  // same size limit (the creator's tier) instead of the 100 MB single-request
  // cap. A poster frame still needs the multipart route.
  if (!options.thumbnail?.uri) {
    try {
      const result = await resumableUploadFile<{ status?: string; tokenId?: number; replaced?: boolean }>({
        endpoint: '/draft_video/resumable',
        uri: video.uri,
        name: video.name || `replacement_${Date.now()}.mp4`,
        mimeType: video.type || 'video/mp4',
        metadata: { postType: 'video', replaceTokenId: Number(tokenId) },
        abortRef: options.abortRef,
        onProgress: options.onProgress,
      });
      // An API that predates replacement makes a draft instead; send the file the old way.
      if (result?.replaced) {
        return { result: true, tokenId: result.tokenId ?? Number(tokenId), transcodingStatus: 'pending' };
      }
    } catch (e) {
      if (!(e instanceof ResumableUnsupportedError)) throw e;
    }
  }

  const formData = new FormData();
  // Field order is the contract: the server reads files[0] as the video and
  // files[1] as the optional poster frame, exactly as the mint path does.
  formData.append('video', {
    uri: video.uri,
    name: video.name || `replacement_${Date.now()}.mp4`,
    type: video.type || 'video/mp4',
  } as any);
  if (options.thumbnail?.uri) {
    formData.append('thumbnail', {
      uri: options.thumbnail.uri,
      name: options.thumbnail.name || `poster_${Date.now()}.jpg`,
      type: options.thumbnail.type || 'image/jpeg',
    } as any);
  }

  return xhrUploadFormData<ReplaceVideoResponse>({
    endpoint: `/nft/${encodeURIComponent(String(tokenId))}/video`,
    formData,
    onProgress: options.onProgress,
    abortRef: options.abortRef,
  });
}

/**
 * Put a post whose processing failed back through the encoder.
 *
 * Sends nothing: the server kept the file the creator uploaded, which is the
 * only reason this is a button rather than a second upload over mobile data.
 * Throws with the server's own message — a post that failed before the
 * archive existed has nothing to retry from and says so.
 */
export async function retryTranscode(tokenId: number | string): Promise<ReplaceVideoResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  return apiClient.post<ReplaceVideoResponse>(
    `/nft/${encodeURIComponent(String(tokenId))}/retry-transcode`,
    {},
    { isAuthRequired: true },
  );
}

export interface ToggleVisibilityResponse {
  result: boolean;
  data?: Record<string, any>;
}

/**
 * Toggle visibility of a video (show/hide from public feeds).
 * POST /api/token_visibility
 */
export async function togglePostVisibility(tokenId: number | string, isHidden: boolean): Promise<ToggleVisibilityResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  try {
    const res = await apiClient.post<ToggleVisibilityResponse>('/token_visibility', { id: Number(tokenId), isHidden }, { isAuthRequired: true });
    return res;
  } catch (e) {
    console.error('[NFTService] togglePostVisibility error', e);
    throw e;
  }
}

export interface DeletePostResponse {
  result: boolean;
  message?: string;
}

/**
 * Soft deletes a video/post by setting isDeleted to true.
 * DELETE /api/nft/{tokenId}
 */
export async function deletePost(tokenId: number | string): Promise<DeletePostResponse> {
  if (tokenId == null) throw new Error('tokenId required');
  try {
    const res = await apiClient.delete<DeletePostResponse>(`/nft/${encodeURIComponent(String(tokenId))}`, { isAuthRequired: true });
    return res;
  } catch (e) {
    console.error('[NFTService] deletePost error', e);
    throw e;
  }
}

/** Take down somebody else's post. Moderators only, checked on the server. */
export async function modDeletePost(tokenId: number | string): Promise<DeletePostResponse> {
  return apiClient.delete<DeletePostResponse>(`/mod-content/post/${encodeURIComponent(String(tokenId))}`, { isAuthRequired: true });
}

export interface ReportContentInput {
  tokenId: number | string;
  reason: string;
  additionalInfo?: string;
}

export interface ReportResponse {
  result: boolean;
  message?: string;
}

/**
 * Report content for review.
 * POST /api/report/content
 */
export async function reportContent(input: ReportContentInput): Promise<ReportResponse> {
  if (input.tokenId == null) throw new Error('tokenId required');
  try {
    const res = await apiClient.post<ReportResponse>('/report/content', {
      tokenId: Number(input.tokenId),
      reason: input.reason,
      additionalInfo: input.additionalInfo || '',
    }, { isAuthRequired: true });
    return res;
  } catch (e) {
    console.error('[NFTService] reportContent error', e);
    throw e;
  }
}

export interface ReportUserInput {
  userId: string;
  reason: string;
  additionalInfo?: string;
}

/**
 * Report a user for review.
 * POST /api/report/user
 */
export async function reportUser(input: ReportUserInput): Promise<ReportResponse> {
  if (!input.userId) throw new Error('userId required');
  try {
    const res = await apiClient.post<ReportResponse>('/report/user', {
      userId: input.userId,
      reason: input.reason,
      additionalInfo: input.additionalInfo || '',
    }, { isAuthRequired: true });
    return res;
  } catch (e) {
    console.error('[NFTService] reportUser error', e);
    throw e;
  }
}

export interface ReportStatusResponse {
  hasReported: boolean;
  reportId?: string;
}

/**
 * Check if the current user has already reported this content.
 * GET /api/report/content/status/:tokenId
 */
export async function getContentReportStatus(tokenId: number | string): Promise<ReportStatusResponse> {
  try {
    const res = await apiClient.get<ReportStatusResponse>(
      `/report/content/status/${tokenId}`,
      { isAuthRequired: true }
    );
    return res;
  } catch (e) {
    console.error('[NFTService] getContentReportStatus error', e);
    throw e;
  }
}

/**
 * Check if the current user has already reported this user.
 * GET /api/report/user/status/:userId
 */
export async function getUserReportStatus(userId: string): Promise<ReportStatusResponse> {
  try {
    const res = await apiClient.get<ReportStatusResponse>(
      `/report/user/status/${userId}`,
      { isAuthRequired: true }
    );
    return res;
  } catch (e) {
    console.error('[NFTService] getUserReportStatus error', e);
    throw e;
  }
}

// Who liked a post
export interface LikerUser {
  badgeBalance?: number | string;
  hideBadgeAndBalance?: boolean;
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  followers?: number;
  /** Which of the ten reactions this person left. */
  reaction?: PostReaction;
  likedAt?: string;
}

export interface GetPostLikersInput {
  tokenId: number | string;
  page?: number;
  limit?: number;
}

export interface GetPostLikersResult {
  weightedTotalCount?: number;
  /**
   * False for anyone but the post's owner/minter — and then `data` is empty
   * because the server withheld it, not because nobody reacted. Check this
   * before rendering an empty state.
   */
  canViewLikers: boolean;
  data: LikerUser[];
  /** Per-reaction totals for the whole post; null unless you own it. */
  reactionCounts: Partial<Record<PostReaction, number>> | null;
  anonymousBadgeHolderCount?: number;
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    hasMore: boolean;
  };
}

export interface AnalyticsResponse {
  totals: {
    likes: number;
    followers: number;
    following: number;
    uploads: number;
    receivedTips: number;
    sentTips: number;
  };
  likesOverTime: { date: string; count: number }[];
  followersOverTime: { date: string; count: number }[];
}

export async function getMyAnalytics(range: '7d' | '30d' | '90d' = '30d'): Promise<AnalyticsResponse> {
  return apiClient.get('/my-analytics', { params: { range } });
}

/**
 * The reaction roll-call for a post — who reacted, and with what.
 *
 * Author-only: the API answers everyone else with `canViewLikers: false` and an
 * empty list, so the client gate is only about not offering a dead door.
 *
 * The JWT has to go up for that check to pass, and the page index is 0-based —
 * this used to call a `/likes` route that doesn't exist, unauthenticated and
 * 1-based, which is why the list has been coming back empty.
 */
export async function getPostLikers(input: GetPostLikersInput): Promise<GetPostLikersResult> {
  const { tokenId, page = 0, limit = 50 } = input;
  if (tokenId == null) throw new Error('tokenId required');
  const empty: GetPostLikersResult = {
    canViewLikers: false,
    data: [],
    reactionCounts: null,
    anonymousBadgeHolderCount: 0,
    pagination: { page, limit, totalCount: 0, hasMore: false },
  };
  try {
    const q = new URLSearchParams();
    q.set('tokenId', String(tokenId));
    q.set('page', String(page));
    q.set('limit', String(limit));
    const res = await apiClient.get<GetPostLikersResult>(`/post-likers?${q.toString()}`);
    if (!res) return empty;
    if (Array.isArray(res.data)) rememberPeople(res.data);
    return {
      weightedTotalCount: res.weightedTotalCount,
      canViewLikers: !!res.canViewLikers,
      data: Array.isArray(res.data) ? res.data : [],
      reactionCounts: res.reactionCounts ?? null,
      anonymousBadgeHolderCount: res.anonymousBadgeHolderCount ?? 0,
      pagination: res.pagination ?? { page, limit, totalCount: 0, hasMore: false },
    };
  } catch (e) {
    console.error('[NFTService] getPostLikers error', e);
    throw e;
  }
}

// ─── Comment reports ─────────────────────────────────────────────────────────

export interface ReportCommentInput {
  commentId: number | string;
  reason: string;
  additionalInfo?: string;
}

export interface ReportReasonOption {
  value: string;
  label: string;
}

/**
 * Report a comment for review.
 * POST /api/report/comment
 */
export async function reportComment(input: ReportCommentInput): Promise<ReportResponse> {
  if (input.commentId == null || input.commentId === '') throw new Error('commentId required');
  try {
    const res = await apiClient.post<ReportResponse>('/report/comment', {
      commentId: String(input.commentId),
      reason: input.reason,
      additionalInfo: input.additionalInfo || '',
    }, { isAuthRequired: true });
    return res;
  } catch (e) {
    console.error('[NFTService] reportComment error', e);
    throw e;
  }
}

/**
 * The standardized reasons a comment can be reported for.
 * GET /api/report/reasons/comment
 */
export async function getCommentReportReasons(): Promise<ReportReasonOption[]> {
  try {
    const res = await apiClient.get<{ result: boolean; data?: ReportReasonOption[] }>('/report/reasons/comment');
    return Array.isArray(res?.data) ? res.data : [];
  } catch (e) {
    console.error('[NFTService] getCommentReportReasons error', e);
    throw e;
  }
}

/**
 * Check if the current user has already reported this comment.
 * GET /api/report/comment/status/:commentId
 */
export async function getCommentReportStatus(commentId: number | string): Promise<ReportStatusResponse> {
  try {
    const res = await apiClient.get<{ result: boolean; data?: { hasReported: boolean; report?: { _id?: string } | null } }>(
      `/report/comment/status/${commentId}`,
      { isAuthRequired: true }
    );
    return { hasReported: !!res?.data?.hasReported, reportId: res?.data?.report?._id };
  } catch (e) {
    console.error('[NFTService] getCommentReportStatus error', e);
    throw e;
  }
}

// ─── Post edit history ───────────────────────────────────────────────────────

export interface PostVersion {
  name: string;
  description: string;
  /** When this version went up. */
  at: string | null;
  current: boolean;
}

export interface PostEditHistory {
  editCount: number;
  /** Oldest first, ending with the post as it reads now. Empty when never edited. */
  versions: PostVersion[];
}

/** Earlier versions of a post's title and text. Visible to whoever can see the post. */
export async function getPostEditHistory(tokenId: number | string): Promise<PostEditHistory> {
  const res = await apiClient.get<{ data?: Partial<PostEditHistory> }>(`/nft/${tokenId}/edit-history`);
  return { editCount: res?.data?.editCount ?? 0, versions: res?.data?.versions ?? [] };
}
