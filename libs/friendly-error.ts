/**
 * Error text a person can read
 * ============================
 * A failed request used to reach the screen as whatever the runtime said:
 * "TypeError: Network request failed", "AbortError: Aborted", "Failed to
 * fetch". That is English system jargon, it is shown untranslated in every
 * language, and on a flaky connection it often appears for a request that
 * actually went through.
 *
 * Every error and warning toast passes its text through here. A dropped or
 * timed-out connection becomes one translated line; a leaked programming error
 * ("undefined is not an object") becomes the generic failure line; a server
 * that is overloaded or down ("ThrottlerException: Too Many Requests", a
 * gateway's HTML page) says it is busy; anything else keeps its words but
 * loses a leading "Error:" / "TypeError:" label.
 *
 * @module libs/friendly-error
 */
import { translateCopy } from '../i18n/copy';

/** Messages that mean the network ate the request rather than the server refusing it. */
const NETWORK_MESSAGE =
  /network request failed|failed to fetch|fetch failed|network ?error|networkerror|load failed|network connection was lost|internet connection appears to be offline|not connected to the internet|request timed out|requesttimeouterror|timed out|\btimeout\b|aborterror|\baborted\b|econnreset|econnrefused|econnaborted|etimedout|enotfound|enetunreach|ehostunreach|socket hang up|could not connect to the server|failed to send a request to the edge function/i;

/** Names the runtime gives a request that never got an answer. */
const NETWORK_NAMES = new Set(['AbortError', 'TimeoutError', 'NetworkError', 'RequestTimeoutError']);

/** A leaked runtime error, which means nothing to the person reading it. */
const RUNTIME_ERROR =
  /^(?:uncaught\s+)?(?:TypeError|ReferenceError|SyntaxError|RangeError|EvalError|URIError)\b|undefined is not (?:an object|a function)|null is not an object|cannot read propert(?:y|ies) of|is not a function|is not defined\b|unexpected token|returned a non-2xx status code/i;

/**
 * What a framework or gateway answers by itself when it is overloaded or down.
 * Only the stock phrase: a limit the API explains in its own words stays.
 */
const SERVER_BUSY =
  /^(?:\[?[a-z]*(?:exception|error)\s*:\s*)?(?:(?:error\s*)?(?:429|50[0234])\s*:?\s*)?(?:too many requests|internal (?:server )?error|bad gateway|service (?:temporarily )?unavailable|gateway time-?out)[.!\]]*$|^\s*<(?:!doctype|html)\b/i;

/** A refusal in one bare word, which every server sends when the sign-in has run out. */
const SIGNED_OUT = /^(?:(?:401|error)[:\s]+)?(?:unauthori[sz]ed|not authenticated|authentication required)[.!]?$/i;

/** "Error: x", "TypeError: x", "[Error: x]": the label a runtime prefixes onto a message. */
const ERROR_LABEL = /^\s*\[?\s*(?:uncaught\s+)?(?:[A-Z][A-Za-z]*)?Error\s*:\s*/;

function messageOf(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && 'message' in (error as object)) {
    return String((error as { message?: unknown }).message ?? '');
  }
  return '';
}

/** True when the error (or its message) means the connection failed, not the server. */
export function isNetworkFailure(error: unknown): boolean {
  if (!error) return false;
  const name = typeof error === 'object' ? (error as { name?: unknown }).name : undefined;
  if (typeof name === 'string' && NETWORK_NAMES.has(name)) return true;
  const message = messageOf(error);
  // React Native reports a dead fetch as a bare TypeError.
  if (typeof TypeError !== 'undefined' && error instanceof TypeError && !message.trim()) return true;
  return NETWORK_MESSAGE.test(message);
}

/** The one line shown for any connection failure, in the reader's language. */
export function networkFriendlyText(): string {
  return translateCopy('netError.friendly', {
    defaultValue: 'Connection problem. Check your internet and try again.',
  });
}

/** The one line shown when the server is overloaded or down, in the reader's language. */
export function serverBusyText(): string {
  return translateCopy('netError.busy', { defaultValue: 'Riftn is busy right now. Try again in a moment.' });
}

/** True for a stock "too many requests" / 5xx answer that says nothing useful to a person. */
export function isServerBusyMessage(message: unknown): boolean {
  return typeof message === 'string' && SERVER_BUSY.test(message.trim());
}

function genericFailureText(): string {
  return translateCopy('copy.ab827e3fe17d', { defaultValue: 'Something went wrong' });
}

/**
 * The text to show for `message`: a connection failure becomes the friendly
 * line, a leaked runtime error the generic one, and anything else loses its
 * "Error:" label.
 */
export function friendlyErrorText(message: string): string {
  if (typeof message !== 'string' || !message) return message;
  if (NETWORK_MESSAGE.test(message)) return networkFriendlyText();
  if (isServerBusyMessage(message)) return serverBusyText();
  if (RUNTIME_ERROR.test(message)) return genericFailureText();
  const trimmed = message.trim();
  if (SIGNED_OUT.test(trimmed)) {
    return translateCopy('copy.94f5e55e39ef', { defaultValue: 'You were signed out. Sign in again.' });
  }
  if (!ERROR_LABEL.test(trimmed)) return message;
  // "[Error: x]" is how a thrown error prints when stringified whole.
  const bare = /^\[.*\]$/.test(trimmed) ? trimmed.slice(1, -1) : trimmed;
  return bare.replace(ERROR_LABEL, '').trim() || genericFailureText();
}

/** What a page prints in place when something failed: the reason in plain words, or `fallback`. */
export function errorLine(error: unknown, fallback?: string): string {
  if (isNetworkFailure(error)) return networkFriendlyText();
  return friendlyErrorText(messageOf(error)) || fallback || genericFailureText();
}
