import { apiClient } from '../libs/api.client';
import { seedBlockedAuthors, setAuthorBlocked, setBlockedByAuthors } from '../libs/blocked-authors';

/** Item returned in the paginated block list */
export interface BlockListItem {
  blockId: string;
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  reason?: string;
  blockedAt: string;
}

/** Paginated block list response */
export interface BlockListResponse {
  status: boolean;
  total: number;
  page: number;
  limit: number;
  pages: number;
  items: BlockListItem[];
}

/** Block status between two users */
export interface BlockStatus {
  status: boolean;
  youBlocked: boolean;
  blockedYou: boolean;
  isBlocked: boolean;
}

/** Response from POST /block */
export interface BlockUserResponse {
  status: boolean;
  message: string;
  blockId: string;
  blocked: {
    address: string;
    username?: string;
    displayName?: string;
  };
}

/** Response from DELETE /block/:address */
export interface UnblockUserResponse {
  status: boolean;
  message: string;
  address: string;
}

/**
 * Block a user by wallet address. Idempotent.
 *
 * Every block in the app comes through here, so this is where the session's
 * blocked-authors list learns of it and their content leaves the screen.
 */
export const blockUser = async (address: string, reason?: string): Promise<BlockUserResponse> => {
  const res = await apiClient.post<BlockUserResponse>('/block', { address, reason });
  setAuthorBlocked(address, true);
  setAuthorBlocked(res?.blocked?.address, true);
  return res;
};

/**
 * Unblock a user by wallet address.
 */
export const unblockUser = async (address: string): Promise<UnblockUserResponse> => {
  const res = await apiClient.delete<UnblockUserResponse>(`/block/${encodeURIComponent(address)}`);
  setAuthorBlocked(address, false);
  setAuthorBlocked(res?.address, false);
  return res;
};

/**
 * Get paginated list of users you have blocked.
 */
export const getBlockList = async (page = 1, limit = 20): Promise<BlockListResponse> => {
  const res = await apiClient.get<BlockListResponse>(`/block?page=${page}&limit=${limit}`);
  seedBlockedAuthors(res?.items?.map((item) => item.address));
  return res;
};

/** Every address on one of the two lists. The server gives 50 a page. */
async function allAddresses(path: string): Promise<string[]> {
  const found: string[] = [];
  for (let page = 1; page <= 20; page++) {
    const res = await apiClient.get<BlockListResponse>(`${path}?page=${page}&limit=50`);
    found.push(...(res?.items ?? []).map((item) => item.address));
    if (page >= (res?.pages ?? 0)) break;
  }
  return found;
}

/**
 * Reads who the account blocked and who blocked it, so both stay off screen
 * after a restart. `isCurrent` drops an answer that lands after an account switch.
 */
export const loadBlockedAuthors = async (isCurrent: () => boolean): Promise<void> => {
  const [mine, theirs] = await Promise.allSettled([allAddresses('/block'), allAddresses('/block/blocked-by')]);
  if (!isCurrent()) return;
  if (mine.status === 'fulfilled') seedBlockedAuthors(mine.value);
  if (theirs.status === 'fulfilled') setBlockedByAuthors(theirs.value);
};
