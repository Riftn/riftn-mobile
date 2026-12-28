/**
 * Supabase fallback through the apex relay.
 *
 * The project host sits on Cloudflare addresses, and some networks black-hole
 * those (see ROUTING-RECOVERY.md in dehubweb). dehub.io resolves to our own
 * nginx, which forwards `/_sb/<path>` to the project unchanged, so a client that
 * cannot reach Supabase directly can still refresh its session, read rows and
 * load storage through the website hostname.
 *
 * Same rules as the API fallback in api.client.ts: direct first, and only a
 * request that is safe to send twice is replayed after a transport failure.
 * An HTTP error status is an answer, not a routing problem, and never switches
 * route. Once direct has failed, every Supabase request (writes included — a
 * first send, not a replay) goes through the relay for RELAY_WINDOW_MS, then
 * direct is probed again. Realtime websockets do not pass through fetch and
 * are not covered.
 */
import env from '../config/env';
import { createLogger } from './logger';
import { translateCopy as _translateCopy } from '../i18n/copy';

const log = createLogger('SupabaseRelay');

// The relay forwards to this project only, so a build pointed anywhere else
// never uses it.
const RELAY_PROJECT_URL = 'https://aigxuutjaqsywioxjefr.supabase.co';
const DIRECT_BASE_URL = (env.SUPABASE_URL || '').replace(/\/+$/, '');
// riftn.com is the host people reach in the browser when the project host is
// blocked (the web client relays through it too), so the app uses the same one.
const RELAY_BASE_URL = 'https://riftn.com/_sb';
const RELAY_ENABLED = DIRECT_BASE_URL === RELAY_PROJECT_URL;

export const RELAY_WINDOW_MS = 10 * 60 * 1000;

/**
 * React Native's Android client never times out by itself, so a request that
 * gets no answer stays pending for good, and so does the screen waiting on it.
 * Every request gets a ceiling here, on whichever route it takes. Only file
 * uploads go without one: how long they take depends on the file.
 *
 * A read moves to the other route when its time is up. A write never does (it
 * may have arrived): it fails as the network failure it is, and the person can
 * try again. Edge functions are stopped by the platform after 150 s, so their
 * ceiling only catches a connection that has died.
 */
const DIRECT_READ_DEADLINE_MS = 15_000;
const REQUEST_DEADLINE_MS = 30_000;
const FUNCTION_DEADLINE_MS = 180_000;
/** Signing out waits for this answer behind a full-screen cover, and signs out without it anyway. */
const LOGOUT_DEADLINE_MS = 5_000;

let relayUntil = 0;
// Set when the relay answered with something that is not Supabase (before the
// web side ships `/_sb`, the SPA catch-all serves index.html there). While set,
// a direct failure stays a plain failure instead of routing into a dead end.
let relayUnusableUntil = 0;

function readUrl(input: RequestInfo | URL): string | null {
  if (typeof input === 'string') return input;
  if (typeof URL !== 'undefined' && input instanceof URL) return input.toString();
  return null;
}

function reusableBody(body: BodyInit | null | undefined): boolean {
  return body == null ||
    typeof body === 'string' ||
    (typeof FormData !== 'undefined' && body instanceof FormData) ||
    (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) ||
    (typeof Blob !== 'undefined' && body instanceof Blob);
}

/**
 * Translation functions only read text and return a translation, so sending
 * one twice does no harm. Without this, a blocked network left every
 * translation (posts, chat, captions, transcripts) pending forever while the
 * same text translated fine in the browser.
 */
const READ_ONLY_FUNCTION = /^\/functions\/v1\/translate-(?:text|caption|transcript)(?:[?#]|$)/;

function isReadOnlyFunction(path: string, init?: RequestInit): boolean {
  return (init?.method || 'GET').toUpperCase() === 'POST' && READ_ONLY_FUNCTION.test(path);
}

function isFile(body: BodyInit | null | undefined): boolean {
  return (typeof FormData !== 'undefined' && body instanceof FormData) ||
    (typeof Blob !== 'undefined' && body instanceof Blob) ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body as ArrayBufferView);
}

function isRead(path: string, init?: RequestInit): boolean {
  const method = (init?.method || 'GET').toUpperCase();
  return ((method === 'GET' || method === 'HEAD') && !path.startsWith('/functions/')) || isReadOnlyFunction(path, init);
}

/** How long this request may stay unanswered, or null for a file upload. */
function deadlineFor(path: string, init?: RequestInit): number | null {
  if (path.startsWith('/auth/v1/logout')) return LOGOUT_DEADLINE_MS;
  if (isRead(path, init)) return REQUEST_DEADLINE_MS;
  if (path.startsWith('/storage/') || isFile(init?.body)) return null;
  return path.startsWith('/functions/') ? FUNCTION_DEADLINE_MS : REQUEST_DEADLINE_MS;
}

/** Named, because its text is translated: isNetworkFailure knows it by name. */
class RequestTimedOut extends TypeError {
  override name = 'RequestTimeoutError';
}

/** fetch that gives up after `ms`. A caller's own cancel still comes through as theirs. */
async function boundedFetch(
  baseFetch: typeof fetch,
  url: string,
  init: RequestInit | undefined,
  ms: number | null,
): Promise<Response> {
  if (ms === null) return baseFetch(url, init);
  const signal = init?.signal ?? undefined;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  let timedOut = false;
  if (signal?.aborted) cancel();
  else signal?.addEventListener?.('abort', cancel, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, ms);
  try {
    return await baseFetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    // Our deadline reads as an AbortError, which callers treat as their own
    // cancel. Surface it as the network failure it is.
    if (timedOut) throw new RequestTimedOut(_translateCopy('copy.5d9780ca6b35', { defaultValue: 'This took too long. Try again.' }));
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', cancel);
  }
}

function canReplay(path: string, init?: RequestInit): boolean {
  if (!reusableBody(init?.body)) return false;
  const method = (init?.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return true;
  if (isReadOnlyFunction(path, init)) return true;
  // A refresh-token grant is the one POST worth replaying: without it the
  // session dies while direct is unreachable. GoTrue accepts the same refresh
  // token again within its reuse interval and returns the session it already
  // issued, rather than treating the second use as token theft and revoking
  // the family. A refresh that ran out of time is not replayed on the spot,
  // so a replay follows a failed send, not a slow one.
  return method === 'POST' && /^\/auth\/v1\/token\?(?:.*&)?grant_type=refresh_token(?:&|$)/.test(path);
}

/** The gateway stamps every response, errors included; the SPA and nginx's own error pages do not. */
function fromSupabase(res: Response): boolean {
  return Boolean(res?.headers?.get?.('sb-project-ref') || res?.headers?.get?.('sb-request-id'));
}

function directFailed(path: string, err: unknown) {
  const now = Date.now();
  if (now < relayUnusableUntil) return;
  if (now >= relayUntil) log.warn('direct Supabase unreachable, using relay', { path: path.split('?', 1)[0] }, err);
  relayUntil = now + RELAY_WINDOW_MS;
}

function relayFailed(path: string) {
  log.warn('relay did not answer as Supabase, staying direct', { path: path.split('?', 1)[0] });
  relayUntil = 0;
  relayUnusableUntil = Date.now() + RELAY_WINDOW_MS;
}

export function createSupabaseRelayFetch(baseFetch: typeof fetch = fetch): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = readUrl(input);
    if (!RELAY_ENABLED || !url || !url.startsWith(`${DIRECT_BASE_URL}/`)) return baseFetch(input, init);
    const path = url.slice(DIRECT_BASE_URL.length);
    const relayUrl = RELAY_BASE_URL + path;
    const signal = init?.signal ?? undefined;
    const replayable = canReplay(path, init);
    const read = isRead(path, init);
    const deadline = deadlineFor(path, init);

    if (Date.now() < relayUntil) {
      let relayError: unknown;
      try {
        const res = await boundedFetch(baseFetch, relayUrl, init, deadline);
        if (fromSupabase(res)) return res;
        relayFailed(path);
        relayError = new TypeError(_translateCopy('copy.14101cfd7af1', { defaultValue: 'Network request failed' }));
      } catch (err) {
        relayError = err;
      }
      // The relay answer is unusable or never came. A read can still try
      // direct once; a write may have reached the project, so it fails as is.
      if (!replayable || signal?.aborted) throw relayError;
      const res = await boundedFetch(baseFetch, url, init, deadline);
      relayUntil = 0;
      return res;
    }

    try {
      return await boundedFetch(baseFetch, url, init, read ? DIRECT_READ_DEADLINE_MS : deadline);
    } catch (err) {
      const timedOut = err instanceof RequestTimedOut;
      // A caller's own cancel is not a routing problem.
      if (signal?.aborted && !timedOut) throw err;
      // Nor is a function that takes too long.
      if (timedOut && deadline === FUNCTION_DEADLINE_MS) throw err;
      directFailed(path, err);
      if (!replayable || (timedOut && !read) || Date.now() < relayUnusableUntil) throw err;
      try {
        const res = await boundedFetch(baseFetch, relayUrl, init, deadline);
        if (fromSupabase(res)) return res;
        relayFailed(path);
      } catch (relayErr) {
        if (signal?.aborted) throw relayErr;
      }
      throw err;
    }
  };
}
