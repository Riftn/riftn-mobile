import { Platform, Share, type ShareContent, type ShareOptions } from "react-native";
import { track } from "./analytics";
import { IS_APP_STORE_BUILD } from "../config/storefront";

// Matches web's affiliateRef VALID rule after upper-casing.
const CODE = /^[A-Z0-9_-]{3,40}$/;
const DEHUB_URL = /https?:\/\/(?:www\.)?(?:dehub\.io|riftn\.com)(?=[/?#\s]|$)[^\s]*/gi;
const TRAILING_PUNCTUATION = /[.,!?;:)\]]+$/;


// Remove only the SPA escape flag. Keep signed query bytes, attribution and fragments intact.
function publicShareUrl(url: string): string {
  if (!/^(?:https?:\/\/(?:www\.)?(?:riftn\.com|dehub\.io)(?=[/?#]|$)|\/(?!\/))/i.test(url)) return url;
  const [beforeHash, ...fragment] = url.split('#');
  const query = beforeHash.indexOf('?');
  if (query < 0) return url;
  const parts = beforeHash.slice(query + 1).split('&');
  if (!parts.includes('app=1')) return url;
  const keep = parts.filter(part => part !== 'app=1').join('&');
  return [beforeHash.slice(0, query) + (keep ? '?' + keep : ''), ...fragment].join('#');
}

let ownCode: string | null = null;

/** The signed-in wallet's invite code, or null to stop tagging shares. */
export function setShareRefCode(code: string | null | undefined): void {
  // The paid referral programme stays out of the App Store build (3.1.5).
  if (IS_APP_STORE_BUILD) { ownCode = null; return; }
  const upper = code?.trim().toUpperCase() ?? "";
  ownCode = CODE.test(upper) ? upper : null;
}

export const getShareRefCode = (): string | null => ownCode;

/**
 * Tag a dehub.io link with `?ref=CODE` so web and the app credit the sharer
 * (first touch wins on both). Other hosts, /r/ invite links and links that
 * already carry a ref are returned untouched.
 */
export function withShareRef(url: string, code: string | null = ownCode, parameter: 'ref' | 'live_ref' = 'ref'): string {
  url = publicShareUrl(url);
  if (!url || !code) return url;
  const match = url.match(/^https?:\/\/(?:www\.)?(?:dehub\.io|riftn\.com)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i);
  if (!match) return url;
  const [, path = "", query = "", hash = ""] = match;
  if (/^\/r\//i.test(path)) return url;
  if (/[?&](ref|aff|live_ref)=/i.test(query)) return url;
  const base = url.slice(0, url.length - query.length - hash.length);
  const tagged = `${query ? `${query}&` : "?"}${parameter}=${encodeURIComponent(code)}`;
  return `${base}${tagged}${hash}`;
}

export function withLiveShareRef(url: string, isPublic: boolean): string {
  return isPublic && !IS_APP_STORE_BUILD ? withShareRef(url, ownCode, 'live_ref') : url;
}

/** Tag every dehub.io link inside free text, leaving trailing punctuation outside the URL. */
export function withShareRefText(text: string, code: string | null = ownCode): string {
  if (!text) return text;
  return text.replace(DEHUB_URL, (raw) => {
    const tail = raw.match(TRAILING_PUNCTUATION)?.[0] ?? "";
    return withShareRef(raw.slice(0, raw.length - tail.length), code) + tail;
  });
}

export function shareContentWithRef(content: ShareContent, code: string | null = ownCode): ShareContent {
  const next = { ...content } as ShareContent & { message?: string; url?: string };
  if (next.message) next.message = withShareRefText(next.message, code);
  if (next.url) next.url = withShareRef(next.url, code);
  return next;
}

/**
 * Share.share for dehub.io links: adds the sharer's ref code and records the
 * share. iOS reports the chosen activity; Android's sheet does not.
 */
export async function shareWithRef(
  content: ShareContent,
  options?: ShareOptions,
  kind = "link",
): ReturnType<typeof Share.share> {
  // Live callers have already tagged their public post URL. Keep private live
  // links plain, and don't apply the ordinary sign-in referral to live shares.
  const tagged = kind === 'live' ? shareContentWithRef(content, null) : shareContentWithRef(content);
  const result = await (options ? Share.share(tagged, options) : Share.share(tagged));
  if (result.action === Share.sharedAction) {
    track("share", {
      kind,
      channel: result.activityType || (Platform.OS === "android" ? "android_chooser" : "unknown"),
      has_ref: kind === 'live'
        ? /[?&]live_ref=/.test(`${tagged.message ?? ''} ${tagged.url ?? ''}`)
        : !!ownCode,
    });
  }
  return result;
}
