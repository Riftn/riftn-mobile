import { apiClient } from "../libs";
import { rememberPeople } from "../libs/known-people";


export interface ToggleRepostResponse {
  status: boolean;
  reposted: boolean;
  repostCount: number;
  message: string;
}

export interface GetUserRepostsParams {
  address: string;
  page?: number;
  limit?: number;
}

export interface GetUserRepostsResponse {
  result: any[];
  pagination?: {
    page: number;
    limit: number;
    totalCount: number;
    hasMore: boolean;
  };
}


/**
 * Toggle repost on a post. If already reposted, removes the repost.
 * Endpoint: POST /repost
 */
export async function toggleRepost(tokenId: number): Promise<ToggleRepostResponse> {
  try {
    const res = await apiClient.post<ToggleRepostResponse>("/repost", { tokenId }, { isAuthRequired: true });
    const data = (res as any)?.data ?? res;
    return data;
  } catch (e) {
    console.error("[repost.service] toggleRepost error", e);
    throw e;
  }
}

/**
 * Get posts reposted by a user (paginated with full token data).
 * Endpoint: GET /reposts?address={address}&page={page}&limit={limit}
 */
export async function getUserReposts(params: GetUserRepostsParams): Promise<GetUserRepostsResponse> {
  const { address, page = 1, limit = 20 } = params;
  const query = new URLSearchParams({
    address,
    page: String(page),
    limit: String(limit),
  }).toString();

  try {
    const res = await apiClient.get<any>(`/reposts?${query}`, {
      isAuthRequired: true,
    });
    const wrapper = res?.data ?? res;
    return {
      result: Array.isArray(wrapper?.result) ? wrapper.result : [],
      pagination: wrapper?.pagination,
    };
  } catch (e) {
    console.error("[repost.service] getUserReposts error", e);
    throw e;
  }
}


export interface RepostUserRaw {
  address: string;
  repostedAt?: string;
  isFollowing?: boolean;
  user?: {
    username?: string;
    displayName?: string;
    avatarImageUrl?: string;
    avatarUrl?: string;
    followers?: number;
    address?: string;
    badgeBalance?: number | string | null;
    badge_balance?: number | string | null;
    hideBadgeAndBalance?: boolean;
  };
  account?: RepostUserRaw["user"];
  minterUser?: RepostUserRaw["user"];
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  avatarUrl?: string;
  badgeBalance?: number | string | null;
  badge_balance?: number | string | null;
  hideBadgeAndBalance?: boolean;
}

/** Normalised repost-user (flat shape expected by the UI row). */
export interface RepostUser {
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  followers?: number;
  repostedAt?: string;
  badgeBalance?: number | string | null;
  hideBadgeAndBalance?: boolean;
}

/** Map the raw API shape into the flat UI shape. */
function normaliseRepostUser(raw: RepostUserRaw): RepostUser {
  const u = raw.user || raw.account || raw.minterUser;
  const badgeBalance = u?.badgeBalance ?? u?.badge_balance ?? raw.badgeBalance ?? raw.badge_balance;
  const hideBadgeAndBalance = u?.hideBadgeAndBalance ?? raw.hideBadgeAndBalance;
  return {
    address: u?.address || raw.address,
    username: u?.username || raw.username,
    displayName: u?.displayName || raw.displayName,
    avatarImageUrl: u?.avatarImageUrl || u?.avatarUrl || raw.avatarImageUrl || raw.avatarUrl,
    followers: u?.followers,
    repostedAt: raw.repostedAt,
    ...(badgeBalance != null ? { badgeBalance } : {}),
    ...(hideBadgeAndBalance != null ? { hideBadgeAndBalance: !!hideBadgeAndBalance } : {}),
  };
}

export interface GetRepostUsersParams {
  tokenId: number | string;
  page?: number;
  limit?: number;
}

export interface GetRepostUsersResponse {
  result: RepostUser[];
  pagination?: {
    page: number;
    limit: number;
    totalCount: number;
    hasMore: boolean;
  };
}

/**
 * Get users who reposted a specific post (paginated).
 * Endpoint: GET /repost/users?tokenId={tokenId}&page={page}&limit={limit}
 */
export async function getRepostUsers(params: GetRepostUsersParams): Promise<GetRepostUsersResponse> {
  const { tokenId, page = 1, limit = 20 } = params;
  const query = new URLSearchParams({
    tokenId: String(tokenId),
    page: String(page),
    limit: String(limit),
  }).toString();

  try {
    const res = await apiClient.get<any>(`/repost/users?${query}`, {
      isAuthRequired: true,
    });
    const wrapper = res?.data ?? res;
    const rawItems: RepostUserRaw[] = Array.isArray(wrapper?.result) ? wrapper.result : [];
    const people = rawItems.map(normaliseRepostUser);
    rememberPeople(people);
    return {
      result: people,
      pagination: wrapper?.pagination,
    };
  } catch (e) {
    console.error("[repost.service] getRepostUsers error", e);
    throw e;
  }
}

export interface GetQuotePostsParams {
  tokenId: number | string;
  page?: number;
  limit?: number;
}

export interface GetQuotePostsResponse {
  result: any[];
  pagination?: {
    page: number;
    limit: number;
    totalCount: number;
    hasMore: boolean;
  };
}

/**
 * Create a quote post (its own token referencing another post; minting it
 * on-chain is optional, same as any other post).
 * Endpoint: POST /quote_post (multipart/form-data)
 *
 * Returns mint signature to complete on-chain mint (same 2-step as user_mint).
 */
export interface CreateQuotePostResponse {
  r: string;
  s: string;
  v: number;
  createdTokenId: string | number;
  timestamp: number;
  /** URI suffix from the mint API — carries the quote text on chain. */
  uri?: string;
  quotedTokenId: number;
  isQuotePost: boolean;
}

export async function createQuotePost(formData: FormData): Promise<CreateQuotePostResponse> {
  try {
    const res = await apiClient.post<CreateQuotePostResponse>("/quote_post", formData, {
      isAuthRequired: true,
    });
    const data = (res as any)?.data ?? res;
    return data;
  } catch (e) {
    console.error("[repost.service] createQuotePost error", e);
    throw e;
  }
}

/**
 * Get quote posts for a specific post (paginated).
 * Endpoint: GET /quotes?tokenId={tokenId}&page={page}&limit={limit}
 */
export async function getQuotePosts(params: GetQuotePostsParams): Promise<GetQuotePostsResponse> {
  const { tokenId, page = 1, limit = 20 } = params;
  const query = new URLSearchParams({
    tokenId: String(tokenId),
    page: String(page),
    limit: String(limit),
  }).toString();

  try {
    const res = await apiClient.get<any>(`/quotes?${query}`, {
      isAuthRequired: true,
    });
    const wrapper = res?.data ?? res;
    return {
      result: Array.isArray(wrapper?.result) ? wrapper.result : [],
      pagination: wrapper?.pagination,
    };
  } catch (e) {
    console.error("[repost.service] getQuotePosts error", e);
    throw e;
  }
}

// ─── Governance proposal reposts ─────────────────────────────────────
// Proposals live in Supabase with no tokenId, so they have their own endpoints
// keyed by the proposal's uuid.

/** Repost or un-repost a governance proposal. Endpoint: POST /repost/proposal */
export async function toggleProposalRepost(
  proposalId: string,
  hint?: { title?: string; author?: string },
): Promise<ToggleRepostResponse> {
  const res = await apiClient.post<ToggleRepostResponse>(
    "/repost/proposal",
    { proposalId, title: hint?.title, author: hint?.author },
    { isAuthRequired: true },
  );
  return (res as any)?.data ?? res;
}

/** Repost count for a proposal and whether the viewer reposted it. Endpoint: GET /repost/proposal */
export async function getProposalRepostState(
  proposalId: string,
  signedIn: boolean,
): Promise<{ count: number; reposted: boolean }> {
  const res = await apiClient.get<any>(`/repost/proposal?proposalId=${encodeURIComponent(proposalId)}`, {
    isAuthRequired: signedIn,
  });
  const data = res?.data ?? res;
  return { count: Number(data?.count) || 0, reposted: !!data?.reposted };
}
