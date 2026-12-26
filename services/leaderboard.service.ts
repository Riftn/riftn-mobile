import { apiClient } from '../libs/api.client';
import { supabase } from './supabase';
import env from '../config/env';
import { getAuthToken } from '../libs/auth.utils';
import { tokenRefreshManager } from '../libs/token-refresh';
import { rememberPeople } from '../libs/known-people';

export type LeaderboardSortMode =
  | 'holdings'
  | 'sentTips'
  | 'receivedTips'
  | 'followers'
  | 'likes'
  | 'subscribers'
  | 'live';
export type LeaderboardPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

import type { AudienceFields, Metric } from '../libs/audience-board';
export interface LeaderboardUser extends AudienceFields {
  account: string;
  username?: string;
  userDisplayName?: string;
  avatarUrl?: string;
  /** Null when the holder hides their balance. */
  total: number | null;
  sentTips: number;
  receivedTips: number;
  followers: number;
  likes: number;
  subscribers?: number;
  badgeBalance?: number;
  badgeLock?: unknown;
  /** Change over the selected period; only on period rows. */
  delta?: number;
  hideBadgeAndBalance?: boolean;
  /** Live board: seconds of the longest stream, all live time, and how many streams. */
  liveLongest?: number;
  liveTotal?: number;
  /** Outside wallets counted in `total`, when there are any. */
  linkedWallets?: number;
  liveStreams?: number;
  liveTitle?: string;
  liveAt?: string;
  isLive?: boolean;
}

export interface LeaderboardResult {
  byWalletBalance: LeaderboardUser[];
}

export interface LeaderboardData {
  result: LeaderboardResult;
  hasHistoricalData?: boolean;
}

export interface LeaderboardResponse {
  success: boolean;
  data?: LeaderboardData;
  error?: string;
}

interface CacheShape {
  data: LeaderboardData;
  timestamp: number;
}

/** Boards the API can answer for a day / week / month / year. */
const LIVE_PERIOD_SORTS = new Set<string>(['sentTips', 'receivedTips', 'followers']);

const CACHE_DURATION = 60 * 1000; // matches the API's one-minute board
/** sort+period → board. Bounded: six sorts by five periods would otherwise sit in memory forever. */
const MAX_MEMORY_ENTRIES = 12;
const sortCaches = new Map<string, CacheShape>();

function memoryKey(sort: string, period: string): string {
  return `${sort}:${period}`;
}

function remember(key: string, data: LeaderboardData, timestamp: number) {
  rememberPeople(data.result.byWalletBalance);
  // Re-insert so the key moves to the newest position, then drop the oldest.
  sortCaches.delete(key);
  sortCaches.set(key, { data, timestamp });
  while (sortCaches.size > MAX_MEMORY_ENTRIES) {
    const oldest = sortCaches.keys().next().value;
    if (oldest === undefined) break;
    sortCaches.delete(oldest);
  }
}

/** How long to wait on the server cache before giving up and asking the API. */
const SERVER_CACHE_TIMEOUT_MS = 2500;
/** After a network-level failure, stop asking for a minute. */
const SERVER_CACHE_CIRCUIT_BREAKER_MS = 60_000;
let skipServerCacheUntil = 0;

/** The API answers in three shapes depending on the route version; read all of them. */
function normaliseEntries(raw: any): LeaderboardUser[] {
  if (Array.isArray(raw?.result)) return raw.result;
  if (Array.isArray(raw?.result?.byWalletBalance)) return raw.result.byWalletBalance;
  if (Array.isArray(raw?.data?.result?.byWalletBalance)) return raw.data.result.byWalletBalance;
  if (Array.isArray(raw)) return raw;
  return [];
}

/**
 * The daily `leaderboard_cache` copy, built by the refresh-leaderboard-cache
 * edge function. It is the only source of the day/week/month/year boards, and
 * the fallback for all-time boards when the API cannot be reached.
 */
async function fetchServerCache(
  sort: string,
  period: LeaderboardPeriod,
  force: boolean,
): Promise<LeaderboardData | null> {
  if (!force && Date.now() < skipServerCacheUntil) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SERVER_CACHE_TIMEOUT_MS);
  try {
    const { data, error } = await supabase
      .from('leaderboard_cache')
      .select('data')
      .eq('sort_mode', sort)
      .eq('period', period)
      .abortSignal(controller.signal)
      .single();

    if (error || !data?.data) {
      if (error?.message && /network|fetch|abort|timeout/i.test(error.message)) {
        skipServerCacheUntil = Date.now() + SERVER_CACHE_CIRCUIT_BREAKER_MS;
      }
      return null;
    }
    const payload = data.data as any;
    const entries = normaliseEntries(payload);
    if (!entries.length && !Array.isArray(payload?.result?.byWalletBalance)) return null;
    return {
      result: { byWalletBalance: entries },
      hasHistoricalData: payload?.hasHistoricalData,
    };
  } catch (err) {
    console.warn('[Leaderboard] server cache unavailable:', err);
    skipServerCacheUntil = Date.now() + SERVER_CACHE_CIRCUIT_BREAKER_MS;
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function objectToGetParams(obj: Record<string, any>): string {
  const params = Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v)))
    .join('&');
  return params ? `?${params}` : '';
}

export interface GetLeaderboardParams {
  metric?: Metric;
  sort?: LeaderboardSortMode | string;
  period?: LeaderboardPeriod;
  /** Skip the in-memory board and the circuit breaker — pull-to-refresh. */
  force?: boolean;
}

/**
 * The board this session last loaded for a sort and period, however old, or
 * undefined. For the first frame only: the page draws it and then asks again.
 */
export function peekLeaderboard(sort: string, period: string): LeaderboardData | undefined {
  return sortCaches.get(memoryKey(sort, period))?.data;
}

export async function getLeaderboard(params?: GetLeaderboardParams): Promise<LeaderboardResponse> {
  const { sort = 'holdings', period = 'all', force = false } = params || {};
  if (sort === 'likes') {
    const metric = params?.metric || 'posts';
    const query = objectToGetParams({ sort, period, metric });
    const response: any = await apiClient.get('/leaderboard' + query, { isAuthRequired: false });
    const board = response?.data ?? response;
    if (board?.metric !== metric || !Array.isArray(board.result?.byWalletBalance)) {
      return { success: false, error: 'Ranking unavailable' };
    }
    return { success: true, data: board };
  }
  const now = Date.now();
  const key = memoryKey(sort, period);
  // Time on air is counted on the API for every period; it has no daily copy.
  if (sort === 'live') {
    const kept = sortCaches.get(key);
    if (!force && kept && now - kept.timestamp < CACHE_DURATION) return { success: true, data: kept.data };
    const res: any = await apiClient.get(`/leaderboard${objectToGetParams({ sort, period })}`, { isAuthRequired: false });
    const board = res?.result ? res : res?.data;
    if (!Array.isArray(board?.result?.byWalletBalance)) return { success: false, error: 'Ranking unavailable' };
    const data: LeaderboardData = { result: { byWalletBalance: board.result.byWalletBalance }, hasHistoricalData: true };
    remember(key, data, now);
    return { success: true, data };
  }
  // Tips and followers have period boards counted live on the API. The
  // older sources below stay as the fallback while the API is down.
  if (period !== 'all' && LIVE_PERIOD_SORTS.has(sort)) {
    try {
      const res: any = await apiClient.get(`/leaderboard${objectToGetParams({ sort, period })}`, { isAuthRequired: false });
      if (res?.success === false) throw new Error(res?.error || 'Failed to fetch leaderboard data');
      // An API without period boards ignores `period` and answers all-time rows.
      if ((res?.period ?? res?.data?.period) !== period) throw new Error('API has no live period boards yet');
      const entries = normaliseEntries(res);
      if (!Array.isArray(res?.result?.byWalletBalance) && !Array.isArray(res?.data?.result?.byWalletBalance)) {
        throw new Error('Leaderboard response had no rows');
      }
      const data: LeaderboardData = { result: { byWalletBalance: entries }, hasHistoricalData: true };
      remember(key, data, now);
      return { success: true, data };
    } catch (error) {
      console.warn('[Leaderboard] live period board unavailable, using the daily copy:', error);
    }
  }

  if (sort === 'followers' && period !== 'all') {
    const { data, error } = await supabase.functions.invoke<LeaderboardData>('follower-rankings', { body: { period } });
    if (data && !error) return { success: true, data };
    // Support the interval before the separate Supabase deployment seals the cache.
    const board = await fetchServerCache(sort, period, force);
    if (!board) return { success: false, error: 'Follower rankings are unavailable' };
    const { getAccountSummaries } = await import('./user.service');
    const rows = board.result.byWalletBalance;
    const profiles = await getAccountSummaries(rows.map(row => row.account));
    const visible = new Set(profiles.filter(p => p.followerCountVisible === true && !p.isBanned).map(p => p.address.toLowerCase()));
    // Older API versions expose this preference on profiles, before it was
    // included in account summaries. The current follower board covers most
    // rows in one request. Period-only entrants use a bounded profile lookup.
    const legacy = profiles.filter(p => p.followerCountVisible === undefined && !p.isBanned);
    if (legacy.length) {
      const current = (await getLeaderboard({ sort: 'followers', period: 'all' })).data?.result.byWalletBalance ?? [];
      const ranked = new Set(current.map(row => row.account.toLowerCase()));
      const remaining: string[] = [];
      for (const profile of legacy) {
        const address = profile.address.toLowerCase();
        if (ranked.has(address)) visible.add(address);
        else remaining.push(address);
      }
      for (let i = 0; i < remaining.length; i += 4) {
        const details = await Promise.allSettled(remaining.slice(i, i + 4).map(async address => {
          const response = await apiClient.get<{ result?: { address?: string; isBanned?: boolean; customs?: { followVisibility?: string } } }>(
            `/account_info/${address}`, { isAuthRequired: false },
          );
          return response?.result;
        }));
        for (const [offset, result] of details.entries()) {
          const profile = result.status === 'fulfilled' ? result.value : undefined;
          const address = remaining[i + offset];
          if (profile?.address?.toLowerCase() === address && !profile.isBanned && profile.customs?.followVisibility !== 'hidden') {
            visible.add(address);
          }
        }
      }
    }
    return { success: true, data: { ...board, result: { byWalletBalance: rows.filter(row => visible.has(row.account.toLowerCase())) } } };
  }
  const cached = sort === 'followers' ? undefined : sortCaches.get(key);
  if (!force && cached && now - cached.timestamp < CACHE_DURATION) {
    return { success: true, data: cached.data };
  }

  // All-time boards come straight from the API. It recomputes each board at
  // most once a minute, while the `leaderboard_cache` copy is only rebuilt
  // once a day, so reading the cache first showed a board up to a day old.
  // The cache is kept as the fallback when the API is down, and it is still
  // the only source for the day/week/month/year boards.
  if (period === 'all') {
    try {
      const res: any = await apiClient.get(`/leaderboard${objectToGetParams({ sort })}`, { isAuthRequired: false });
      if (res?.success === false) throw new Error(res?.error || 'Failed to fetch leaderboard data');
      const data: LeaderboardData = {
        result: { byWalletBalance: normaliseEntries(res) },
        hasHistoricalData: true,
      };
      if (sort !== 'followers') remember(key, data, now);
      return { success: true, data };
    } catch (error) {
      console.warn('[Leaderboard] live board unavailable, using the server cache:', error);
    }
  }

  const fromServerCache = sort === 'followers' ? null : await fetchServerCache(sort, period, force);
  if (fromServerCache) {
    remember(key, fromServerCache, now);
    return { success: true, data: fromServerCache };
  }

  // The API cannot answer a period question; an all-time board dressed as
  // "this week" would be wrong, and an empty one would read as "nobody".
  if (cached) return { success: true, data: cached.data };
  if (period !== 'all') throw new Error(`Leaderboard period "${period}" is unavailable`);
  return { success: false, error: 'Failed to fetch leaderboard data' };
}

export interface RefreshPositionResult {
  success: boolean;
  added?: boolean;
  balance?: number;
  reason?: string;
  error?: string;
}

/**
 * Ask the refresh-leaderboard-user function to re-read the caller's balance.
 *
 * The wallet comes off the verified Riftn token — no address parameter — so a
 * signed-out caller has nothing to send and gets an error before the network.
 * The server holds a ten-minute cooldown per wallet; the screen adds a
 * thirty-second one so a double tap does not burn it.
 */
export async function refreshMyLeaderboardPosition(): Promise<RefreshPositionResult> {
  await tokenRefreshManager.ensureFreshToken();
  const token = await getAuthToken();
  if (!token) throw new Error('not-authenticated');
  const res = await fetch(`${env.SUPABASE_URL}/functions/v1/refresh-leaderboard-user`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      'x-dehub-token': token,
    },
    body: '{}',
  });
  const result = (await res.json().catch(() => ({}))) as RefreshPositionResult;
  if (!res.ok) return { success: false, error: result?.error || `HTTP ${res.status}` };
  return result;
}
