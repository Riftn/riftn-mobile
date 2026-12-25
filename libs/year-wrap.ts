import { WEBSITE_LINK } from '../config/links';

/**
 * The yearly wrap up. riftn.com draws it; the app shows that page full screen,
 * already signed in, and does the parts a web view can't (save, share, start a
 * post or a story). Only its owner can open one, so the app always opens the
 * signed-in person's own, whichever name the link carried.
 */
export const WRAP_YEAR = 2026;
const LAST_DAY = Date.UTC(WRAP_YEAR + 1, 1, 1);
const ORIGIN = new URL(WEBSITE_LINK).origin;

/** The button sits on a profile until the end of January. */
export const wrapUpInSeason = (now = Date.now()) => now < LAST_DAY;

export const wrapUpUrl = (name: string) => `${ORIGIN}/${encodeURIComponent(name.replace(/^@+/, ''))}/${WRAP_YEAR}wrapup`;

/**
 * What the wrap up screen loads. riftn.com once sent these to the profile with
 * a permanent redirect, which phones keep for good; the extra part makes it a
 * new address, so the kept redirect is never used.
 */
export const wrapUpAppUrl = (name: string) => `${wrapUpUrl(name)}?from=app`;

/** `/<name>/2026wrapup`, as path segments. */
export const isWrapUpPath = (segments: string[]) => segments.length === 2 && segments[1].toLowerCase() === `${WRAP_YEAR}wrapup`;

/** Only the wrap up itself may load in the signed-in view. */
export function isWrapUpPage(value: string): boolean {
  try {
    const url = new URL(value);
    return url.origin === ORIGIN && !url.username && !url.password && isWrapUpPath(url.pathname.split('/').filter(Boolean));
  } catch {
    return false;
  }
}

/** For a link tapped in the app (a chat, a notification): the same page on the app's own scheme. */
export function wrapUpAppLink(value: string): string | null {
  const own = value.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:dehub\.io|riftn\.com)\/([^/?#]+)\/([^/?#]+)\/?(?:[?#].*)?$/i);
  return own && isWrapUpPath([own[1], own[2]]) ? `dehub://${own[1]}/${own[2]}` : null;
}

export interface WrapUpSession {
  token: string;
  expiresAt: number;
  wallet: string;
  user: Record<string, unknown>;
}

/**
 * Runs before the page does. The session lives in memory only: nothing is left
 * behind in the web view's storage for other riftn.com pages the app shows, and
 * without a refresh token the page can never rotate the app's own sign-in.
 */
export function wrapUpScript(session: WrapUpSession): string {
  const held = {
    dehub_token: session.token,
    dehub_token_expires_at: String(session.expiresAt),
    dehub_wallet: session.wallet,
    dehub_user: JSON.stringify(session.user),
  };
  const data = JSON.stringify(held).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
  return `(function(){
if(location.origin!==${JSON.stringify(ORIGIN)}||window.__riftnYearApp)return;
window.__riftnYearApp=true;
window.__riftnYearVideo=true;
var held=${data};
var p=Storage.prototype,get=p.getItem,set=p.setItem,del=p.removeItem;
var ours=function(s,k){return s===window.localStorage&&/^dehub_(token|refresh_token|wallet|user|connection_source|supabase_uid|last_session|rq_cache|profiles)/.test(String(k));};
p.getItem=function(k){return ours(this,k)?(Object.prototype.hasOwnProperty.call(held,k)?held[k]:null):get.call(this,k);};
p.setItem=function(k,v){if(ours(this,k))held[k]=String(v);else set.call(this,k,v);};
p.removeItem=function(k){if(ours(this,k))delete held[k];else del.call(this,k);};
})();true;`;
}

export type WrapUpMessage =
  | { do: 'post' | 'story' | 'save' | 'share'; name: string; picture: string }
  /** One piece of a video, sent in order. */
  | { do: 'video'; what: 'post' | 'story' | 'save'; id: string; part: number; parts: number; seconds: number; data: string }
  | { do: 'open'; path: string }
  | { do: 'copy'; text: string }
  | { do: 'ready' }
  | { do: 'close' };

/** What the page asks the app to do, or null for anything else. */
export function readWrapUpMessage(raw: string): WrapUpMessage | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || m.type !== 'riftn-year') return null;
  switch (m.do) {
    case 'post':
    case 'story':
    case 'save':
    case 'share':
      // A picture is a PNG or JPEG as plain base64, never more than a few MB.
      return typeof m.picture === 'string' && m.picture.length < 30_000_000 && /^(iVBORw0KGgo|\/9j\/)/.test(m.picture)
        ? { do: m.do, name: String(m.name ?? ''), picture: m.picture }
        : null;
    case 'video': {
      const { what, id, part, parts, seconds, data } = m;
      if (what !== 'post' && what !== 'story' && what !== 'save') return null;
      if (typeof id !== 'string' || !/^\d{1,20}$/.test(id) || typeof data !== 'string' || !data || data.length > 1_500_000) return null;
      if (!Number.isInteger(part) || !Number.isInteger(parts) || Number(part) < 0 || Number(part) >= Number(parts) || Number(parts) > 200) return null;
      // An MP4 names itself right after its first four bytes.
      if (part === 0 && !/^AAAA..Z0eXBp/.test(data)) return null;
      return { do: 'video', what, id, part: Number(part), parts: Number(parts), seconds: Math.min(60, Math.max(0, Number(seconds) || 0)), data };
    }
    case 'open':
      return typeof m.path === 'string' && /^\/(?!\/)/.test(m.path) ? { do: 'open', path: m.path } : null;
    case 'copy':
      return typeof m.text === 'string' ? { do: 'copy', text: m.text.slice(0, 2000) } : null;
    case 'ready':
    case 'close':
      return { do: m.do };
    default:
      return null;
  }
}
