import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { clearAllEngagement } from './engagementCache';
import { clearLinkCopyFloors } from './link-copy-floors';
import { clearUnlockedTokens } from './unlocked-tokens';
import { clearBlockedAuthors } from './blocked-authors';
import { clearMutedAuthors } from './muted-authors';
import { queryClient } from '../config/queryClient';

/** Readable after the first unlock since boot, so a call can wake a locked phone signed in. */
const AFTER_FIRST_UNLOCK = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

// Storage keys
export const AUTH_USER_KEY = 'auth_user';
export const AUTH_TOKEN_KEY = 'auth_token';
export const HAS_SEEN_AUTH_KEY = 'has_seen_auth';
export const HAS_SEEN_ONBOARDING_KEY = 'has_seen_onboarding';
export const WEB3_PROVIDER_KEY = 'web3_provider_info';
export const AUTH_METHOD_KEY = 'auth_method';
export const AUTH_METHOD_ADDR_KEY = 'auth_method_address';
export const PREFERRED_CHAIN_ID_KEY = 'preferred_chain_id';
export const PENDING_CHAIN_SWITCH_KEY = 'pending_chain_switch';
export const REFRESH_TOKEN_KEY = 'auth_refresh_token';
export const TOKEN_EXPIRES_AT_KEY = 'auth_token_expires_at';
/** Tags which Supabase identity produced the current Riftn session (dehubweb: dehub_supabase_uid). */
export const SUPABASE_UID_KEY = 'auth_supabase_uid';
/** Set only while a team member is helping run someone else's account (libs/team-session). */
export const TEAM_SESSION_KEY = 'dehub_team_session';

// The access token and its expiry are read before every signed request and
// before every sign-in-gated tap (like, follow, comment). Each read was a
// keychain round trip, two in a row per request, queued natively behind every
// other request's pair. Both are kept in memory after the first read.
//
// Anything that writes these two keys without going through the setters below
// (the account switcher restores a whole session at once) must call
// forgetAuthTokenCopy() afterwards, or the previous account's token is sent.
let tokenCopy: { value: string | null } | null = null;
let expiresAtCopy: { value: number | null } | null = null;
// Bumped on every write and forget, so a read that was already on its way to
// the keychain cannot put an older value back.
let copyEpoch = 0;

/** Drop the in-memory token and expiry; the next read goes to the keychain. */
export function forgetAuthTokenCopy(): void {
  tokenCopy = null;
  expiresAtCopy = null;
  copyEpoch += 1;
}

/**
 * Gets the authentication token from SecureStore
 */
export async function getAuthToken(): Promise<string | null> {
  if (tokenCopy) return tokenCopy.value;
  const epoch = copyEpoch;
  const value = await SecureStore.getItemAsync(AUTH_TOKEN_KEY);
  if (epoch === copyEpoch) tokenCopy = { value };
  return value;
}

/**
 * Sets the authentication token in SecureStore
 */
export async function setAuthToken(token: string): Promise<void> {
  copyEpoch += 1;
  tokenCopy = { value: token };
  try {
    await SecureStore.setItemAsync(AUTH_TOKEN_KEY, token, AFTER_FIRST_UNLOCK);
  } catch (error) {
    forgetAuthTokenCopy();
    throw error;
  }
}

/**
 * Removes the authentication token from SecureStore
 */
export async function removeAuthToken(): Promise<void> {
  copyEpoch += 1;
  tokenCopy = { value: null };
  try {
    await SecureStore.deleteItemAsync('auth_verified_profile_v1');
    await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY);
  } catch (error) {
    forgetAuthTokenCopy();
    throw error;
  }
}

/**
 * Gets the refresh token from SecureStore
 */
export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

/**
 * Sets the refresh token in SecureStore
 */
export async function setRefreshToken(token: string): Promise<void> {
  return SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, AFTER_FIRST_UNLOCK);
}

/**
 * Removes the refresh token from SecureStore
 */
export async function removeRefreshToken(): Promise<void> {
  return SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

/**
 * Gets the token expiration timestamp (epoch ms) from SecureStore
 */
export async function getTokenExpiresAt(): Promise<number | null> {
  if (expiresAtCopy) return expiresAtCopy.value;
  const epoch = copyEpoch;
  const stored = await SecureStore.getItemAsync(TOKEN_EXPIRES_AT_KEY);
  const value = stored ? Number(stored) : null;
  if (epoch === copyEpoch) expiresAtCopy = { value };
  return value;
}

/**
 * Sets the token expiration timestamp (epoch ms) in SecureStore
 */
export async function setTokenExpiresAt(expiresAt: number): Promise<void> {
  const stored = String(expiresAt);
  copyEpoch += 1;
  // What a read of the stored string gives back.
  expiresAtCopy = { value: stored ? Number(stored) : null };
  try {
    await SecureStore.setItemAsync(TOKEN_EXPIRES_AT_KEY, stored, AFTER_FIRST_UNLOCK);
  } catch (error) {
    forgetAuthTokenCopy();
    throw error;
  }
}

/**
 * Removes the token expiration timestamp from SecureStore
 */
export async function removeTokenExpiresAt(): Promise<void> {
  copyEpoch += 1;
  expiresAtCopy = { value: null };
  try {
    await SecureStore.deleteItemAsync(TOKEN_EXPIRES_AT_KEY);
  } catch (error) {
    forgetAuthTokenCopy();
    throw error;
  }
}

export async function getStoredSupabaseUserId(): Promise<string | null> {
  return SecureStore.getItemAsync(SUPABASE_UID_KEY);
}

export async function setStoredSupabaseUserId(userId: string): Promise<void> {
  return SecureStore.setItemAsync(SUPABASE_UID_KEY, userId, AFTER_FIRST_UNLOCK);
}

export async function clearStoredSupabaseUserId(): Promise<void> {
  return SecureStore.deleteItemAsync(SUPABASE_UID_KEY);
}

/**
 * Gets the authenticated user data from SecureStore
 */
export async function getAuthUser<T = any>(): Promise<T | null> {
  const userData = await SecureStore.getItemAsync(AUTH_USER_KEY);
  if (userData) {
    return JSON.parse(userData);
  }
  return null;
}

/**
 * Essential user fields to persist in SecureStore (keep under 2KB limit)
 */
const ESSENTIAL_USER_FIELDS = [
  '_id',
  'address',
  'walletAddress', 
  'username',
  'displayName',
  'bio',
  'avatarImageUrl',
  'avatarUrl',
  'bannerImageUrl',
  'bannerUrl',
  'isCreator',
  'isVerified',
  'followersCount',
  'followingCount',
  // The profile header reads these two. Leaving them out meant every app
  // start showed 0 followers until the account refetch came back.
  'followers',
  'followings',
  'notificationCount',
  'socialLinks',
  'createdAt',
  // The badge beside your name on your own profile reads these. Without them
  // the badge vanished after every app start until the account refetch came
  // back, and never came back if that refetch failed.
  'badgeBalance',
  'ownBadgeBalance',
  'legacyDhbBalance',
  'badgeLock',
  'stakedDHB',
  'hideBadgeAndBalance',
] as const;

/**
 * Sets the authenticated user data in SecureStore
 * Only stores essential fields to stay under the 2KB limit
 */
export async function setAuthUser<T = any>(user: T): Promise<void> {
  // A profile fetch or balance update started for one account can finish after
  // a switch put another account's token in place. Writing it then filed the
  // old account's profile under the new token: the switcher showed the same
  // person on two rows, and the next launch signed the account out.
  if (user && typeof user === 'object' && !(await userMatchesLiveSession(user))) return;
  if (!user || typeof user !== 'object') {
    return SecureStore.setItemAsync(AUTH_USER_KEY, JSON.stringify(user), AFTER_FIRST_UNLOCK);
  }
  
  // Extract only essential fields to keep storage size minimal
  const essentialUser: Record<string, any> = {};
  for (const field of ESSENTIAL_USER_FIELDS) {
    if ((user as any)[field] !== undefined) {
      essentialUser[field] = (user as any)[field];
    }
  }
  
  return SecureStore.setItemAsync(AUTH_USER_KEY, JSON.stringify(essentialUser), AFTER_FIRST_UNLOCK);
}

/**
 * Removes the authenticated user data from SecureStore
 */
export async function removeAuthUser(): Promise<void> {
  return SecureStore.deleteItemAsync(AUTH_USER_KEY);
}

/**
 * Checks if the user has seen the auth screens
 */
export async function hasSeenAuth(): Promise<boolean> {
  const value = await SecureStore.getItemAsync(HAS_SEEN_AUTH_KEY);
  return value === 'true';
}

/**
 * Sets that the user has seen the auth screens
 */
export async function setHasSeenAuth(): Promise<void> {
  return SecureStore.setItemAsync(HAS_SEEN_AUTH_KEY, 'true', AFTER_FIRST_UNLOCK);
}

/**
 * Checks if the user has completed onboarding
 */
export async function hasSeenOnboarding(): Promise<boolean> {
  const value = await SecureStore.getItemAsync(HAS_SEEN_ONBOARDING_KEY);
  return value === 'true';
}

/**
 * Sets that the user has completed onboarding
 */
export async function setHasSeenOnboarding(): Promise<void> {
  return SecureStore.setItemAsync(HAS_SEEN_ONBOARDING_KEY, 'true', AFTER_FIRST_UNLOCK);
}

/**
 * DEV ONLY: Resets onboarding/auth flags to simulate first-time user
 * Call this from console or a dev button to test onboarding flow
 */
export async function __DEV_resetOnboardingFlags(): Promise<void> {
  await SecureStore.deleteItemAsync(HAS_SEEN_AUTH_KEY);
  await SecureStore.deleteItemAsync(HAS_SEEN_ONBOARDING_KEY);
  console.log('[DEV] Onboarding flags reset - restart app to see onboarding');
}

/**
 * Clears all authentication data from SecureStore
 */
export async function clearAuthData(): Promise<void> {
  // Drop this account's optimistic like/save/repost overlay, otherwise it would
  // keep beating the next account's server state for the full TTL.
  try { clearAllEngagement(); } catch {}
  // Same for the link-copy floor: the next account has not copied anything.
  try { clearLinkCopyFloors(); } catch {}
  // Session PPV unlocks are per-account too.
  try { clearUnlockedTokens(); } catch {}
  // And the session's blocked authors: they are this account's blocks.
  try { clearBlockedAuthors(); } catch {}
  try { clearMutedAuthors(); } catch {}
  // The feed query caches are viewer-shaped (isLiked/isSaved ride in the
  // items), keyed without a viewer, and MMKV-persisted for 24h — clearing here
  // is what stops one account's engagement state painting for the next.
  try { queryClient.clear(); } catch {}
  await removeAuthToken();
  await removeRefreshToken();
  await removeTokenExpiresAt();
  await removeAuthUser();
  await SecureStore.deleteItemAsync(WEB3_PROVIDER_KEY);
  try { await SecureStore.deleteItemAsync(AUTH_METHOD_KEY); } catch {}
  try { await SecureStore.deleteItemAsync(AUTH_METHOD_ADDR_KEY); } catch {}
  try { await SecureStore.deleteItemAsync(PREFERRED_CHAIN_ID_KEY); } catch {}
  try { await SecureStore.deleteItemAsync(PENDING_CHAIN_SWITCH_KEY); } catch {}
  try { await SecureStore.deleteItemAsync(TEAM_SESSION_KEY); } catch {}
  try { await clearStoredSupabaseUserId(); } catch {}
}

/**
 * Utility function to create Authorization headers for API requests
 */
export async function createAuthHeaders(): Promise<Record<string, string>> {
  const token = await getAuthToken();
  if (token) {
    return {
      'Authorization': `Bearer ${token}`,
    };
  }
  return {};
}

/**
 * Validates if a token is expired
 * @param token - JWT token to validate
 * @returns boolean indicating if the token is expired
 */
function readTokenClaims(token: string): Record<string, any> | null {
  try {
    const base64Url = token.split('.')[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string): boolean {
  if (!token) return true;
  const claims = readTokenClaims(token);
  // Not a valid JWT, or no exp claim
  if (!claims || typeof claims.exp !== 'number') return true;
  return claims.exp * 1000 < Date.now();
}

/**
 * A wallet-only session (signed in with a wallet, no Supabase account) has no
 * Supabase id to tie the cached profile to. Its own token names the address it
 * was issued to, even once expired, so the cached profile is this session's
 * when the two match. Without this, every launch after the token expired held
 * the logo on a network refresh (6s+ on slow phones), which read as a hang,
 * worst when the launch came from a notification tap.
 */
export function isTokenForCachedUser(user: any, token: string): boolean {
  const address = String(user?.address || user?.walletAddress || '').toLowerCase();
  const claimed = String(readTokenClaims(token)?.address || '').toLowerCase();
  return !!address && address === claimed;
}

/** The wallet a Riftn access token was issued to, or null when it names none. */
/** Addresses a cached user can be signed in as (smart account and owner wallet). */
export function userAddresses(user: unknown): string[] {
  const u = user as { address?: unknown; walletAddress?: unknown } | null;
  return [u?.walletAddress, u?.address]
    .filter((a): a is string => typeof a === 'string' && !!a)
    .map((a) => a.toLowerCase());
}

/**
 * False only when the live token names a wallet and the user is a different
 * account. No token, or a token with no wallet claim, cannot disagree.
 */
export async function userMatchesLiveSession(user: unknown): Promise<boolean> {
  try {
    const issued = tokenAddress(await getAuthToken());
    if (!issued) return true;
    const addresses = userAddresses(user);
    return !addresses.length || addresses.includes(issued);
  } catch {
    return true;
  }
}

export function tokenAddress(token: string | null | undefined): string | null {
  if (!token) return null;
  const claimed = String(readTokenClaims(token)?.address || '').toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(claimed) ? claimed : null;
}

// We avoid serializing full provider objects (non-serializable, circular). Instead store
// minimal connection metadata (e.g., chainId, timestamp) to decide whether a fresh init is needed.

export interface StoredProviderMeta {
  chainId?: number;
  storedAt: number; // epoch ms
}

export type AuthMethod = 'local';

export async function setAuthMethod(method: AuthMethod, address?: string | null): Promise<void> {
  try {
    await SecureStore.setItemAsync(AUTH_METHOD_KEY, method, AFTER_FIRST_UNLOCK);
  } catch {}
  if (address) {
    try { await SecureStore.setItemAsync(AUTH_METHOD_ADDR_KEY, address.toLowerCase(), AFTER_FIRST_UNLOCK); } catch {}
  }
}

export async function getAuthMethod(): Promise<{ method: AuthMethod | null; address: string | null; }> {
  try {
    const [m, a] = await Promise.all([
      SecureStore.getItemAsync(AUTH_METHOD_KEY),
      SecureStore.getItemAsync(AUTH_METHOD_ADDR_KEY),
    ]);
    const method = m === 'local' ? (m as AuthMethod) : null;
    return { method, address: a || null };
  } catch {
    return { method: null, address: null };
  }
}

export async function clearAuthMethod(): Promise<void> {
  try { await SecureStore.deleteItemAsync(AUTH_METHOD_KEY); } catch {}
  try { await SecureStore.deleteItemAsync(AUTH_METHOD_ADDR_KEY); } catch {}
}

export async function setPreferredChainId(id: number): Promise<void> {
  try { await SecureStore.setItemAsync(PREFERRED_CHAIN_ID_KEY, String(id)); } catch {}
}

export async function getPreferredChainId(): Promise<number | null> {
  try {
    const raw = await SecureStore.getItemAsync(PREFERRED_CHAIN_ID_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isNaN(n) ? null : n;
  } catch { return null; }
}

/**
 * Clears the cached auth signature from the stored user object.
 * This forces getOrCreateAuthSignature to generate a fresh signature.
 */
export async function clearAuthSignature(): Promise<void> {
  try {
    const userData = await SecureStore.getItemAsync(AUTH_USER_KEY);
    if (!userData) return;
    const user = JSON.parse(userData);
    if (user?.authSignature) {
      delete user.authSignature;
      await SecureStore.setItemAsync(AUTH_USER_KEY, JSON.stringify(user), AFTER_FIRST_UNLOCK);
    }
  } catch {}
}

const VERIFIED_PROFILE_KEY = 'auth_verified_profile_v1';
export async function rememberVerifiedProfile(uid: string, address: string, token: string): Promise<void> {
  await SecureStore.setItemAsync(VERIFIED_PROFILE_KEY, JSON.stringify({ uid, address: address.toLowerCase(), token }), AFTER_FIRST_UNLOCK);
}
/** Carry an existing verified identity across a successful same-session refresh. */
export async function rotateVerifiedProfileToken(previousToken: string | null, token: string): Promise<void> {
  if (!previousToken) return;
  try {
    const [raw, uid, user, currentToken] = await Promise.all([
      SecureStore.getItemAsync(VERIFIED_PROFILE_KEY), getStoredSupabaseUserId(), getAuthUser(), getAuthToken(),
    ]);
    if (!raw || currentToken !== token) return;
    const marker = JSON.parse(raw);
    const address = user?.address || user?.walletAddress;
    if (!uid || !address || marker.uid !== uid || marker.token !== previousToken || marker.address !== address.toLowerCase()) return;
    await rememberVerifiedProfile(uid, address, token);
  } catch {
    // A missing cache marker must never fail token rotation; boot can reconcile.
  }
}
export async function isVerifiedCachedProfile(user: any, token: string, uid: string): Promise<boolean> {
  try {
    const raw = await SecureStore.getItemAsync(VERIFIED_PROFILE_KEY);
    if (!raw) return false;
    const marker = JSON.parse(raw);
    const address = user?.address || user?.walletAddress;
    return !!address && marker.uid === uid && marker.token === token && marker.address === address.toLowerCase();
  } catch { return false; }
}

/**
 * Whether the keychain answers right now. An incoming call wakes the app on a
 * locked iPhone (VoIP push), and keychain items saved with the default
 * "when unlocked" rule refuse every read until the phone is unlocked. That
 * read error used to look like "nobody is signed in": the app booted signed
 * out and the person landed on the language picker and the sign-in screen.
 */
export async function authStorageReadable(): Promise<boolean> {
  try {
    await SecureStore.getItemAsync(AUTH_TOKEN_KEY);
    await SecureStore.getItemAsync(HAS_SEEN_AUTH_KEY);
    return true;
  } catch {
    return false;
  }
}

/** The keys that say who is signed in, all needed when a call wakes a locked phone. */
const SESSION_KEYS = [
  AUTH_TOKEN_KEY, REFRESH_TOKEN_KEY, TOKEN_EXPIRES_AT_KEY, AUTH_USER_KEY, HAS_SEEN_AUTH_KEY,
  HAS_SEEN_ONBOARDING_KEY, SUPABASE_UID_KEY, AUTH_METHOD_KEY, AUTH_METHOD_ADDR_KEY, VERIFIED_PROFILE_KEY,
];
const UNLOCK_MARKER_KEY = 'auth_keys_after_first_unlock_v1';

/**
 * Re-saves the session keys so the keychain hands them out after the first
 * unlock since boot, also while the phone is locked again: a call can then
 * ring, answer and connect on the lock screen without losing the session.
 * The keychain only takes the new rule on a fresh item (an update keeps the
 * old one), so each key is read, removed and written back. Done once per
 * account; new keys are written with the same rule by the setters above.
 */
export async function keepSessionReadableWhileLocked(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  try {
    const user = await SecureStore.getItemAsync(AUTH_USER_KEY);
    if (!user || !(await SecureStore.getItemAsync(AUTH_TOKEN_KEY))) return;
    let mark = '';
    try { const parsed = JSON.parse(user); mark = String(parsed?.walletAddress || parsed?.address || '').toLowerCase(); } catch {}
    if (!mark) return;
    if ((await SecureStore.getItemAsync(UNLOCK_MARKER_KEY)) === mark) return;
    for (const key of SESSION_KEYS) {
      const value = await SecureStore.getItemAsync(key);
      if (value == null) continue;
      await SecureStore.deleteItemAsync(key);
      try {
        await SecureStore.setItemAsync(key, value, AFTER_FIRST_UNLOCK);
      } catch {
        await SecureStore.setItemAsync(key, value);
      }
    }
    await SecureStore.setItemAsync(UNLOCK_MARKER_KEY, mark, AFTER_FIRST_UNLOCK);
  } catch {
    // Locked, or the keychain is busy: the next launch tries again.
  }
}
