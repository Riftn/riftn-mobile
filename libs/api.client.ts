import { noteImageSizes } from './image-size-hints';
import { showTestVersions } from './post-test';
import { ACCOUNT_BANNED_CODE, noteAccountBanned } from './account-banned';
import { ACCOUNT_DELETED_CODE, deletedAccountMessage } from './deleted-account';
import { noteSignInWall } from './sign-in-wall';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import env from '../config/env';
import { createAuthHeaders, getAuthToken, tokenAddress } from './auth.utils';
import { tokenRefreshManager } from './token-refresh';
import { getDeviceHeaders } from './device';
import { isKidsModeLocked } from './kids-mode-lock';
import { createLogger } from './logger';
import { translateCopy as _translateCopy } from '../i18n/copy';
import { isServerBusyMessage, networkFriendlyText, serverBusyText } from './friendly-error';
import {
  TWO_FACTOR_LOGIN_ENDPOINTS,
  TWO_FACTOR_REQUIRED_CODE,
  awaitTwoFactorCode,
  readTrustTokens,
  twoFactorChallengeOf,
} from './two-factor-login';

const sessionLog = createLogger('SessionRequest');

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
const PLATFORM = Platform.OS; // 'ios' | 'android'

// Do not make the website hostname a mandatory dependency of the native app.
// Reads and explicitly opted-in session establishment can try the apex relay
// after a transport failure. Wallet writes and uploads are never replayed.
const API_DIRECT_BASE_URL = env.API_URL || 'https://api.dehub.io/api';
const API_RELAY_BASE_URL = `${(env.APP_ORIGIN || 'https://dehub.io').replace(/\/+$/, '')}/_api/api`;

/**
 * Wall-clock ceiling on a single request.
 *
 * There was none. `fetch` with no signal hangs for the platform default, which
 * on a degraded mobile radio means a promise that never settles — and one that
 * never settles never rejects, so React Query's `retry` never fires and the
 * caller sits on a skeleton indefinitely with no error and no way back. That is
 * the "the feed just spins forever" report.
 *
 * 20s is generous for an API that normally answers in well under one. It is a
 * backstop against a dead socket, not a latency budget.
 */
const DEFAULT_TIMEOUT_MS = 20_000;

/** Credentials were rejected and the auth UI has been reset to sign-in. */
export class SessionExpiredError extends Error {
  readonly status = 401;
  constructor() {
    super(_translateCopy('copy.0fcfb12dfad0', { defaultValue: 'Sign in first' }));
    this.name = 'SessionExpiredError';
  }
}

/** Uploads push real bytes over a slow uplink, so they get their own ceiling. */
const UPLOAD_TIMEOUT_MS = 120_000;

/**
 * Rejects with something callers can branch on: a timeout is a retryable
 * network condition, not a 4xx, and the two should not look the same to error
 * handling or to the copy shown to the user. The words are for the person
 * (many pages print them as they are); which request stalled is in `url`.
 */
export class RequestTimeoutError extends Error {
  readonly isTimeout = true;
  readonly url: string;
  readonly ms: number;
  constructor(url: string, ms: number) {
    super(networkFriendlyText());
    this.name = 'RequestTimeoutError';
    this.url = url;
    this.ms = ms;
  }
}

/** The phone could not reach the server: the runtime's "Network request failed", in words a person can read. */
export class ConnectionError extends TypeError {
  readonly cause: unknown;
  constructor(cause: unknown) {
    super(networkFriendlyText());
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  body?: any;
  headers?: Record<string, string>;
  isAuthRequired?: boolean;
  /** Keep an account-bound write on its original wallet across token refreshes. */
  expectedAddress?: string;
  params?: Record<string, any>;
  /** Override the request ceiling. Defaults to 20s, or 120s for FormData bodies. */
  timeoutMs?: number;
  /**
   * Skip the console.error on failure. For calls where a non-2xx response is
   * expected control flow the caller fully handles (e.g. the Supabase
   * session-exchange shortcut, which 409s for every first login), so the log
   * doesn't read as a crash.
   */
  quiet?: boolean;
  /**
   * A list that reads on by itself (the Shorts row in Home). When it runs into
   * the signed-out limit it just ends: the sign-in page is for the feed being
   * read, not for a list nobody has scrolled.
   */
  sideRow?: boolean;
  /** Reuse the signed login proof once through the relay if transport fails. */
  retrySession?: boolean;
  /** Internal: this login already went through the two-step check below. */
  twoFactorHandled?: boolean;
}

/**
 * API client that handles auth tokens and standard API interactions
 */
export const apiClient = {
  /**
   * Send a request to the API
   * @param endpoint - API endpoint path
   * @param options - Request options
   * @returns Promise with the response data
   */
  async fetch<T = any>(endpoint: string, options: ApiOptions = {}): Promise<T> {
    const {
      method = 'GET',
      body,
      headers = {},
      isAuthRequired = true,
      params,
      timeoutMs,
      quiet = false,
      sideRow = false,
      retrySession = false,
      twoFactorHandled = false,
    } = options;

    // Two-step sign-in. A login on an account that has it on comes back
    // TWO_FACTOR_REQUIRED; hold it on the code step and hand the caller the
    // session the code unlocked (libs/two-factor-login). The device's
    // "don't ask again" tokens ride along so a trusted phone skips the step.
    if (method === 'POST' && !twoFactorHandled && (TWO_FACTOR_LOGIN_ENDPOINTS as readonly string[]).includes(endpoint)) {
      const trust = await readTrustTokens();
      const loginBody = trust.length && body && typeof body === 'object' ? { ...body, twoFactorTrust: trust } : body;
      try {
        return await this.fetch<T>(endpoint, { ...options, body: loginBody, twoFactorHandled: true });
      } catch (error) {
        const challenge = twoFactorChallengeOf(error);
        if (!challenge) throw error;
        return awaitTwoFactorCode<T>(challenge, (verifyBody) => this.fetch<T>('/auth/2fa/verify', {
          method: 'POST',
          body: verifyBody,
          isAuthRequired: false,
          retrySession: true,
          quiet: true,
          twoFactorHandled: true,
        }));
      }
    }

    // Robust RN FormData detection: works across polyfills/realms
    const isFormData = (
      typeof FormData !== 'undefined' && (
        (body as any) instanceof FormData ||
        (body && (body as any)[Symbol.toStringTag] === 'FormData') ||
        (body && typeof (body as any).append === 'function' && typeof (body as any).getParts === 'function')
      )
    );

    let url = `${API_DIRECT_BASE_URL}${endpoint}`;
    if (params) {
      const qs = Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&');
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }

    // Prepare headers
    const requestHeaders: Record<string, string> = {
      'Accept': 'application/json',
      'X-Client-Type': 'mobile',
      'X-Platform': PLATFORM,
      'X-App-Version': APP_VERSION,
      // Kids Mode travels on every request, signed in or not. The server also
      // reads the flag off the account and that one is authoritative — but
      // /api/feed answers an expired token with 200 and an anonymous item
      // shape rather than a 401, so a lapsed session would be served the
      // ordinary feed with nothing to say anything had changed. This is what
      // survives that. See libs/kids-mode-lock.
      ...(isKidsModeLocked() ? { 'X-Kids-Mode': '1' } : {}),
      ...(await getDeviceHeaders()),
      ...headers,
    };
    if (!isFormData) {
      requestHeaders['Content-Type'] = 'application/json';
    }
    
    // Add auth headers if required
    if (isAuthRequired) {
      // Proactively refresh token if it's about to expire
      await tokenRefreshManager.ensureFreshToken();
      const authHeaders = await createAuthHeaders();
      if (options.expectedAddress && tokenAddress(authHeaders.Authorization?.replace(/^Bearer /, '')) !== options.expectedAddress) {
        throw new Error('Account changed');
      }
      Object.assign(requestHeaders, authHeaders);
    }
    
    // Prepare request options
    const requestOptions: RequestInit = {
      method,
      headers: requestHeaders,
    };

    // Add body if provided
    if (body) {
      requestOptions.body = isFormData ? body : JSON.stringify(body);
    }

    const limitMs = timeoutMs ?? (isFormData ? UPLOAD_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);

    /**
     * One controller per attempt. The 401 path below retries with a fresh
     * token, and that retry needs its own clock rather than whatever was left
     * of the first one's.
     */
    const withTimeout = async (init: RequestInit, allowFallback = true): Promise<Response> => {
      if ((typeof __DEV__ === 'undefined' || !__DEV__) && !/^https:\/\//i.test(url)) {
        throw new Error('The API requires a secure connection');
      }
      const isSessionRequest = retrySession && !isAuthRequired && method === 'POST' &&
        (endpoint === '/mobile/auth' || endpoint === '/web/auth/supabase' || endpoint === '/auth/wallet-challenge');
      if (isSessionRequest) sessionLog.trace?.('session-request-start', { endpoint, route: url.startsWith(API_RELAY_BASE_URL) ? 'relay' : 'direct' });
      // Keep signed proofs and token rotation on their original deadlines.
      const challenge = isSessionRequest && endpoint === '/auth/wallet-challenge' &&
        API_DIRECT_BASE_URL === 'https://api.dehub.io/api';
      const attemptMs = challenge ? Math.min(limitMs, allowFallback ? 4_000 : 10_000) : limitMs;
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, attemptMs);
      try {
        const response = await fetch(url, { ...init, signal: controller.signal });
        if (isSessionRequest) sessionLog.trace?.('session-request-result', { endpoint, status: response.status, route: url.startsWith(API_RELAY_BASE_URL) ? 'relay' : 'direct' });
        return response;
      } catch (err: any) {
        if (isSessionRequest) sessionLog.trace?.('session-request-error', { endpoint, timed_out: timedOut, route: url.startsWith(API_RELAY_BASE_URL) ? 'relay' : 'direct' });
        const transportFailed = timedOut || (err instanceof TypeError && /network|fetch|load failed/i.test(err.message));
        if (allowFallback && (method === 'GET' || (isSessionRequest && transportFailed)) && !isFormData && API_DIRECT_BASE_URL === 'https://api.dehub.io/api' && url.startsWith(`${API_DIRECT_BASE_URL}/`)) {
          clearTimeout(timer);
          url = API_RELAY_BASE_URL + url.slice(API_DIRECT_BASE_URL.length);
          return withTimeout(init, false);
        }
        // An abort we caused reads as a plain AbortError, which is
        // indistinguishable from a caller cancelling. Re-throw as our own type
        // so the difference survives.
        if (timedOut) throw new RequestTimeoutError(url, attemptMs);
        if (transportFailed) throw new ConnectionError(err);
        throw err;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      const response = await withTimeout(requestOptions);

      const status = response.status;
      const contentType = response.headers.get('content-type') || '';
      let rawBody: string | undefined;
      let data: any = undefined;

      // Handle 204 / 205 no content early
      if (status === 204 || status === 205) {
        // @ts-expect-error allow void when caller expects something
        return undefined;
      }

      // Decide how to parse body
      if (contentType.includes('application/json')) {
        try {
          data = await response.json();
        } catch (jsonErr: any) {
          if (response.ok) {
            throw Object.assign(new Error(serverBusyText()), { status, cause: jsonErr });
          }
          // The HTTP status still drives recovery when a gateway returns invalid JSON.
          data = {};
        }
      } else {
        rawBody = await response.text();
        // Try a best-effort JSON parse if body starts with '{' or '['
        const trimmed = rawBody.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            data = JSON.parse(trimmed);
          } catch {
            data = { raw: trimmed };
          }
        } else {
          // Likely HTML / plain text error page
          data = { raw: trimmed };
        }
      }

      if (!response.ok) {
        if (status === 401 && isAuthRequired && !endpoint.includes('/auth/refresh')) {
          // Attempt to refresh the token and retry the request
          const newToken = await tokenRefreshManager.attemptRefresh();
          if (newToken) {
            if (options.expectedAddress && tokenAddress(newToken) !== options.expectedAddress) {
              throw new Error('Account changed');
            }
            requestHeaders['Authorization'] = `Bearer ${newToken}`;
            const retryOptions: RequestInit = {
              method,
              headers: requestHeaders,
            };
            if (body) {
              retryOptions.body = isFormData ? body : JSON.stringify(body);
            }
            const retryResponse = await withTimeout(retryOptions);
            if (retryResponse.ok) {
              const retryContentType = retryResponse.headers.get('content-type') || '';
              if (retryResponse.status === 204 || retryResponse.status === 205) {
                // @ts-expect-error allow void when caller expects something
                return undefined;
              }
              if (retryContentType.includes('application/json')) {
                const retried = await retryResponse.json() as T;
                noteImageSizes(retried);
                await showTestVersions(retried);
                return retried;
              }
              const retryText = await retryResponse.text();
              const trimmedRetry = retryText.trim();
              if (trimmedRetry.startsWith('{') || trimmedRetry.startsWith('[')) {
                try { return JSON.parse(trimmedRetry) as T; } catch { return { raw: trimmedRetry } as any; }
              }
              return { raw: trimmedRetry } as any;
            }
            if (retryResponse.status === 401) {
              await tokenRefreshManager.invalidateSession(newToken);
            } else {
              // Preserve the final response: a rate limit or server failure
              // after refreshing credentials is not another auth failure.
              const retryData = await retryResponse.json().catch(() => ({}));
              const retrySaid = retryData?.message || retryData?.error;
              throw Object.assign(new Error(isServerBusyMessage(retrySaid) ? serverBusyText() : retrySaid || _translateCopy('copy.bdf55b6dc188', { defaultValue: 'Something went wrong. Try again.' })), {
                status: retryResponse.status,
                ...(retryData?.code ? { code: retryData.code } : {}),
              });
            }
            // Retry also failed — fall through to throw
          }
          // Refresh failed or retry failed — throw original 401
          throw await getAuthToken()
            ? Object.assign(new Error(_translateCopy('copy.0fcfb12dfad0', { defaultValue: 'Sign in first' })), { status: 401 })
            : new SessionExpiredError();
        }

        // Prefer API provided message
        const said = data?.message || data?.error || (typeof data === 'string' ? data : undefined);
        const message = isServerBusyMessage(said) || rawBody?.trim().startsWith('<')
          ? serverBusyText()
          : said || _translateCopy('copy.bdf55b6dc188', { defaultValue: 'Something went wrong. Try again.' });
        // Attach status/code so callers that need to branch on the specific
        // failure (e.g. 409 WALLET_NOT_LINKED) don't have to re-parse the message.
        const err: any = new Error(
          data?.code === ACCOUNT_DELETED_CODE ? deletedAccountMessage(data?.signupAfter) : message,
        );
        err.status = status;
        if (data?.code) err.code = data.code;
        if (data?.code === TWO_FACTOR_REQUIRED_CODE) err.body = data;
        if (data?.code === ACCOUNT_BANNED_CODE) noteAccountBanned();
        throw err;
      }

      // No success log here on purpose. It used to be:
      //
      //   console.log(`[apiClient] Success (${url}):`,
      //               JSON.stringify(data).slice(0, 200));
      //
      // which serialised the ENTIRE response on the JS thread — a full feed
      // page, every page — in order to print 200 characters of it. Metro's
      // `pure_funcs: ['console.log']` drops the call in release but not its
      // argument: terser cannot prove `JSON.stringify(data)` is side-effect
      // free, because a `toJSON` getter could do anything. So the serialisation
      // survived minification and ran on every successful request in
      // production. Anything that needs this belongs behind `createLogger`,
      // which is gated on DEBUG.
      noteImageSizes(data);
      const versions = showTestVersions(data);
      if (versions) await versions;
      if (method === 'GET' && !sideRow) noteSignInWall(data);
      return data as T;
    } catch (error) {
      // Not a failure: the login is about to ask for the two-step code.
      if ((error as { code?: string })?.code === TWO_FACTOR_REQUIRED_CODE) throw error;
      if (retrySession && (!quiet || !(error as { status?: number })?.status)) {
        sessionLog.error('login transport or response failed', { endpoint, method, route: url.startsWith(API_RELAY_BASE_URL) ? 'relay' : 'direct' }, error);
      }
      if (!quiet) console.error(`API Error (${url}):`, error);
      throw error;
    }
  },
  
  // Convenience methods for different HTTP methods
  get<T = any>(endpoint: string, options?: Omit<ApiOptions, 'method' | 'body'>): Promise<T> {
    return this.fetch<T>(endpoint, { ...options, method: 'GET' });
  },
  
  post<T = any>(endpoint: string, body: any, options?: Omit<ApiOptions, 'method' | 'body'>): Promise<T> {
    return this.fetch<T>(endpoint, { ...options, method: 'POST', body });
  },
  
  put<T = any>(endpoint: string, body: any, options?: Omit<ApiOptions, 'method' | 'body'>): Promise<T> {
    return this.fetch<T>(endpoint, { ...options, method: 'PUT', body });
  },
  
  delete<T = any>(endpoint: string, options?: Omit<ApiOptions, 'method'>): Promise<T> {
    return this.fetch<T>(endpoint, { ...options, method: 'DELETE' });
  },
  
  patch<T = any>(endpoint: string, body: any, options?: Omit<ApiOptions, 'method' | 'body'>): Promise<T> {
    return this.fetch<T>(endpoint, { ...options, method: 'PATCH', body });
  },
  
  /**
   * Check if user is authenticated by validating the token
   */
  async isAuthenticated(): Promise<boolean> {
    try {
      const token = await getAuthToken();
      if (!token) return false;
      
      // You could make a lightweight API call to validate the token
      // Or check token expiration locally
      
      return true;
    } catch (error) {
      return false;
    }
  }
};
