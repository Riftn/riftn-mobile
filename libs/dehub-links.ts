import { isShortKey } from "./store-links";
import { DIGITAL_PURCHASES_ENABLED } from '../config/storefront';
/**
 * Riftn Entity Links
 * ==================
 * One parser for every Riftn URL that deserves to render as a card instead of
 * as a link: posts, profiles, communities, community invites, stores, store
 * listings and events. The web app has the same module at `src/lib/dehub-links.ts`
 * — keep the two in step, because a link built on one client is read on the other.
 *
 * Before this, mobile recognised exactly one shape: `/post/<id>` in a DM, matched
 * by a regex living inside MessageBubble. Everything else — a shop item, a
 * community, an event — arrived as a bare URL in every surface of the app.
 *
 * Two rules worth keeping:
 *
 * 1. **Host is checked.** Only our own hosts (and host-less paths, which can
 *    only be ours) get a card. A card is a claim that the content is Riftn's.
 * 2. **The link is kept.** `path` is the URL as written, so a link carrying a
 *    query string still resolves to the thing it pointed at.
 */

import i18n from 'i18next';
import { isEnsHandle } from './ens-handle';
import { RESERVED_LINK_SEGMENTS } from './reserved-usernames';
import { cutFromText } from './cut-from-text';
import { appPageFor } from './app-page-paths';

export type DehubLinkKind =
  | 'post'
  | 'profile'
  | 'community'
  | 'communityInvite'
  | 'store'
  | 'listing'
  | 'event'
  | 'stage'
  | 'bounty'
  | 'film'
  | 'app'
  | 'proposal'
  | 'skill'
  | 'featureRequest'
  | 'page';

export interface DehubLinkMatch {
  kind: DehubLinkKind;
  /** The exact substring matched in the source text — strip by this. */
  raw: string;
  /** Path + query exactly as the link pointed. */
  path: string;
  tokenId?: string;
  /** `/app/post/<title-slug>`: a post's readable address, resolved to a tokenId on use. */
  articleSlug?: string;
  /** `/newpost/<n>`: an off-chain post's own number, resolved to a tokenId on use. */
  newPostId?: string;
  /** `/posts/<n>/b/<commentId>`: one entry in the author's thread under a post. */
  commentId?: string;
  username?: string;
  /** Set when a profile link points at one of its public playlists (`?playlist=<id>`). */
  playlistId?: string;
  slug?: string;
  code?: string;
  storeId?: string;
  listingId?: string;
  eventNumber?: string;
  stageId?: string;
  /** Set when the link used the short form (/stages/7) instead of the uuid. */
  stageShortId?: string;
  /**
   * `/bounty/<job_number>` or the legacy `/work/<uuid>` — `useWorkJob` resolves
   * either shape, so the raw key is carried through rather than split in two.
   */
  bountyJobKey?: string;
  /** `/build?feature=<uuid>` — one card on the Build board. */
  featureRequestId?: string;
  /** Any other page of ours (Leaderboard, Shorts, an arcade game...). */
  pagePath?: string;
  /** `/apps/<slug>` — a mini app in the store. */
  appSlug?: string;
  /** `/app/governance/<uuid>` — a governance proposal. */
  proposalId?: string;
  skillSlug?: string;
  /** `/cinema/film/<id>` or `/cinema/series/<id>`: a JustWatch title id. */
  filmId?: string;
  /** The API's name for the URL's `film` / `series` segment. */
  filmObjectType?: 'movie' | 'show';
}

// ── Hosts ───────────────────────────────────────────────────────────────────

function isDehubHost(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, '');
  if (h === 'localhost' || h === '127.0.0.1') return true;
  if (h === 'dehub.io' || h.endsWith('.dehub.io')) return true;
  if (h === 'riftn.com' || h.endsWith('.riftn.com')) return true;
  // dehub.app: the APK download page. Builder apps live on dhb.gg, never trusted.
  if (h === 'dehub.app' || h === 'www.dehub.app') return true;
  if (h === 'dehub.net' || h.endsWith('.dehub.net')) return true;
  if (h.endsWith('.pages.dev') || h.endsWith('.workers.dev')) return true;
  return false;
}

/**
 * Single-segment paths that belong to a route, not to a person. `/:username`
 * is the catch-all on web, so without this every product page would parse as a
 * profile that does not exist.
 */
const RESERVED_ROOT_SEGMENTS = RESERVED_LINK_SEGMENTS;

// ── Tokenising ──────────────────────────────────────────────────────────────

const ABSOLUTE_URL_RE = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?\/[^\s<>"'`]*/gi;
// `stage` sits alongside the /app prefix rather than under it because web's
// invite route is top-level — /stage/:id, not /app/stage/:id. The optional `s`
// also admits the short share form, /stages/7. `bounty` and `work` are the
// same story for bounty detail pages — /bounty/7 is canonical, /work/<uuid>
// is the pre-numbering form still out in the wild.
const BARE_PATH_RE = /\/(?:app|apps|communities|stages?|bounty|work|governance)\/[^\s<>"'`]*/gi;
const TRAILING_PUNCTUATION_RE = /[.,;:!?)\]}>"']+$/;

function trimTrailingPunctuation(token: string): string {
  let out = token;
  for (;;) {
    const trimmed = out.replace(TRAILING_PUNCTUATION_RE, '');
    if (trimmed === out) return out;
    out = trimmed;
  }
}

// ── Parsing ─────────────────────────────────────────────────────────────────

/** Split a URL into host / pathname / search without relying on the URL class. */
function splitUrl(raw: string): { host: string | null; pathname: string; search: string } | null {
  const withoutScheme = raw.replace(/^https?:\/\//i, '');
  const hashIndex = withoutScheme.indexOf('#');
  const noFragment = hashIndex >= 0 ? withoutScheme.slice(0, hashIndex) : withoutScheme;

  if (raw.startsWith('/')) {
    const [p, q = ''] = noFragment.split('?');
    return { host: null, pathname: p, search: q };
  }

  const slash = noFragment.indexOf('/');
  if (slash < 0) return null;
  const host = noFragment.slice(0, slash);
  const rest = noFragment.slice(slash);
  const [p, q = ''] = rest.split('?');
  return { host, pathname: p, search: q };
}

function queryParam(search: string, key: string): string | null {
  for (const pair of search.split('&')) {
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    try {
      if (decodeURIComponent(pair.slice(0, eq)) === key) {
        return decodeURIComponent(pair.slice(eq + 1));
      }
    } catch { continue; }
  }
  return null;
}

/** Parse a single URL (or bare path) into the entity it points at. */
export function parseDehubLink(input: string): DehubLinkMatch | null {
  if (!input) return null;
  const raw = trimTrailingPunctuation(input.trim());
  if (!raw) return null;

  // Only the directory opens the native Git view. Preserve repository and profile links.
  if (/^(?:https?:\/\/)?git\.riftn\.com(?:\/(?:build\/?)?)?(?:#\/?)?$/i.test(raw) ||
      /^(?:https?:\/\/)?(?:www\.)?riftn\.com\/(?:app\/)?build(?:\/git\/?|\?tab=git)$/i.test(raw)) {
    return { raw, kind: 'page', pagePath: '/build/git', path: '/build?tab=git' };
  }
  if (/^(?:https?:\/\/)?git\.riftn\.com\//i.test(raw)) return null;

  const parts = splitUrl(raw);
  if (!parts) return null;
  if (parts.host && !isDehubHost(parts.host)) return null;

  const segments = parts.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  const path = `${parts.pathname}${parts.search ? `?${parts.search}` : ''}`;
  const base = { raw, path } as const;

  // Both /app/communities/… and /communities/… are live web routes.
  const isAppScoped = segments[0] === 'app';
  const scoped = isAppScoped ? segments.slice(1) : segments;

  if (isAppScoped && scoped.length === 1 && scoped[0] === 'assistant') {
    const skillSlug = queryParam(parts.search, 'skill');
    // A skill link cards as the skill; the bare page falls through and
    // cards as the Assistant page below.
    if (skillSlug && /^[a-z0-9-]{1,80}$/.test(skillSlug)) return { ...base, kind: 'skill', skillSlug };
    if (skillSlug) return null;
  }

  // ── post ──
  if (isAppScoped && (scoped[0] === 'post' || scoped[0] === 'video') && scoped[1]) {
    if (/^\d+$/.test(scoped[1])) return { ...base, kind: 'post', tokenId: scoped[1] };
    // The readable address every share button now copies (iron-man-7932):
    // letters, digits and dashes with at least one letter. Same rule as web.
    if (scoped[0] === 'post' && /^[a-z0-9][a-z0-9-]*$/i.test(scoped[1]) && /[a-z]/i.test(scoped[1]) && !/^[a-f\d]{24}$/i.test(scoped[1])) {
      return { ...base, kind: 'post', articleSlug: scoped[1].toLowerCase() };
    }
    return null;
  }

  // ── /newpost/:n — an off-chain post's own number ──
  //
  // The link every share button hands out for a post that has not been minted
  // yet. Top-level on web, accepted with /app too. Without this it was a plain
  // link, so in a chat it opened the website instead of the post.
  if (scoped[0] === 'newpost' && scoped[1]) {
    if (!/^\d+$/.test(scoped[1])) return null;
    return { ...base, kind: 'post', newPostId: scoped[1] };
  }

  // ── /posts/:n — the short post form, with the optional thread tail ──
  //
  // /posts/1 is the post; /posts/1/b is the author's thread; /posts/1/b/55 is
  // one entry in it. Same rules as web.
  if (scoped[0] === 'posts' && scoped[1]) {
    if (!/^\d+$/.test(scoped[1])) return null;
    if (scoped[2] !== undefined && scoped[2] !== 'b') return null;
    const commentId = scoped[3];
    if (commentId !== undefined && !/^\d+$/.test(commentId)) return null;
    return { ...base, kind: 'post', tokenId: scoped[1], ...(commentId ? { commentId } : {}) };
  }

  // ── community invite (before the slug form, or ':slug' swallows 'join') ──
  if (scoped[0] === 'communities' && scoped[1] === 'join' && scoped[2]) {
    return { ...base, kind: 'communityInvite', code: scoped[2] };
  }

  // ── community ──
  if (scoped[0] === 'communities' && scoped[1]) {
    if (!/^[a-zA-Z0-9_-]+$/.test(scoped[1])) return null;
    return { ...base, kind: 'community', slug: scoped[1] };
  }

  // ── store / listing ──
  if (DIGITAL_PURCHASES_ENABLED && scoped[0] === 'stores' && scoped.length === 3 && isShortKey(scoped[2])) {
    return { ...base, kind: 'listing', storeId: scoped[1], listingId: scoped[2] };
  }
  if (DIGITAL_PURCHASES_ENABLED && scoped[0] === 'stores' && scoped.length === 2) {
    const storeId = scoped[1];
    if (!/^[a-fA-F0-9-]{8,}$/.test(storeId) && !isShortKey(storeId)) return null;
    const listingId = queryParam(parts.search, 'listing');
    if (listingId && /^[a-fA-F0-9-]{8,}$/.test(listingId)) {
      return { ...base, kind: 'listing', storeId, listingId };
    }
    return { ...base, kind: 'store', storeId };
  }

  // ── event ──
  if (isAppScoped && scoped[0] === 'events' && scoped[1]) {
    if (!/^\d+$/.test(scoped[1])) return null;
    return { ...base, kind: 'event', eventNumber: scoped[1] };
  }

  // ── stage — the invite / announcement link ──
  //
  // Deliberately not app-scoped: web's route is top-level. Accepted either way
  // so a hand-typed /app/stage/... still cards up rather than falling through.
  if (scoped[0] === 'stage' && scoped[1]) {
    if (!/^[a-fA-F0-9-]{8,}$/.test(scoped[1])) return null;
    return { ...base, kind: 'stage', stageId: scoped[1] };
  }

  // ── /stages/:n — the short share form of the same link ──
  //
  // Web's share sheet prefers this form whenever the row has a short_id, so it
  // is the shape most stage links in the wild now use. Only the numeric shape:
  // bare /stages is the hub page, and anything else under it has no route.
  if (scoped[0] === 'stages' && scoped[1]) {
    if (!/^\d+$/.test(scoped[1])) return null;
    // Stage 15 was replaced by stage 18; old links card the new one.
    return { ...base, kind: 'stage', stageShortId: scoped[1] === '15' ? '18' : scoped[1] };
  }

  // ── /cinema/:type/:id — one film or series ──
  //
  // Top-level, like /stage. The type segment is part of the URL because the
  // offers lookup is keyed by object type as well as id. Bare /cinema is the
  // search page and carries nothing to card, so it stays a plain link.
  if (scoped[0] === 'cinema' && scoped[1] && scoped[2]) {
    if (scoped[1] !== 'film' && scoped[1] !== 'series') return null;
    if (!/^\d+$/.test(scoped[2])) return null;
    return {
      ...base,
      kind: 'film',
      filmObjectType: scoped[1] === 'series' ? 'show' : 'movie',
      filmId: scoped[2],
    };
  }

  // ── /bounty/:jobNumber — the canonical bounty detail link ──
  //
  // Top-level, like /stage. Only the numeric shape: bare /bounty has no route
  // of its own (a bounty is always addressed by number).
  if (scoped[0] === 'bounty' && scoped[1]) {
    if (!/^\d+$/.test(scoped[1])) return null;
    return { ...base, kind: 'bounty', bountyJobKey: scoped[1] };
  }

  // ── /app/governance/:uuid — one governance proposal ──
  if (scoped[0] === 'governance' && scoped[1] && !scoped[2]) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(scoped[1])) return null;
    return { ...base, kind: 'proposal', proposalId: scoped[1].toLowerCase() };
  }

  // ── /apps/:slug — one mini app ──
  //
  // Top-level. `dev` is the developer page, not an app, so it stays a plain
  // link; a query string (a deep link into the app) rides along in `path`.
  if (segments[0] === 'apps' && segments[1] && segments[1] !== 'dev' && !segments[2]) {
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(segments[1])) return null;
    return { ...base, kind: 'app', appSlug: segments[1] };
  }

  // ── /work/:uuid — the legacy bounty detail link, from before job numbers ──
  //
  // Bare /work (the board), /work/post, /work/history and /work/disputes are app pages, not
  // entities — like bare /stages, they stay plain links. Only the uuid detail
  // shape cards, `/edit` tail and all, so the card still opens wherever the
  // link pointed.
  if (scoped[0] === 'work' && scoped[1] && scoped[1] !== 'post' && scoped[1] !== 'history' && scoped[1] !== 'disputes') {
    if (!/^[a-fA-F0-9-]{8,}$/.test(scoped[1])) return null;
    return { ...base, kind: 'bounty', bountyJobKey: scoped[1] };
  }

  // ── /build?feature=<uuid> — one request on the Build board ──
  // The board's older addresses, /features and /requests, still card.
  if ((scoped[0] === 'build' || scoped[0] === 'features' || scoped[0] === 'requests') && !scoped[1]) {
    const id = queryParam(parts.search, 'feature') || queryParam(parts.search, 'request');
    if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return { ...base, kind: 'featureRequest', featureRequestId: id.toLowerCase() };
    }
  }

  // ── Any other page of ours ──
  //
  // Host-qualified only, like profiles: riftn.com/app/leaderboard cards as the
  // Leaderboard and opens its screen. Only real pages (libs/app-page-paths)
  // card, so a typo never turns into a card that goes nowhere.
  if (parts.host) {
    const page = appPageFor(parts.pathname);
    if (page === '/build/git') return { ...base, kind: 'page', pagePath: page, path: '/build?tab=git' };
    if (page) return { ...base, kind: 'page', pagePath: page };
  }

  // ── profile ──
  //
  // Host-qualified links only: a bare "/foo" in a sentence is far more likely
  // to be somebody typing a path than a profile link.
  if (parts.host && segments.length === 1) {
    const raw0 = segments[0];
    let username: string;
    try {
      username = decodeURIComponent(raw0).replace(/^@/, '');
    } catch {
      username = raw0.replace(/^@/, '');
    }
    if (!username || RESERVED_ROOT_SEGMENTS.has(username.toLowerCase())) return null;
    // Two admissible shapes, and the dot is what separates them. A username can
    // never contain one, so the charset below excludes it and `favicon.ico`
    // stops carding up as somebody's profile. A verified `.eth` name is the
    // exception — an alias on the account, not a username — and it is admitted
    // by suffix rather than by charset because ENS names may be non-ASCII,
    // which this pattern cannot express.
    if (!isEnsHandle(username) && !/^[a-zA-Z0-9_-]{2,40}$/.test(username)) return null;
    // A copied playlist link (`/<handle>?tab=playlists&playlist=<id>`) cards
    // as that playlist, not as the person who made it.
    const playlistId = queryParam(parts.search, 'playlist');
    if (playlistId && /^[a-zA-Z0-9_-]{1,64}$/.test(playlistId)) return { ...base, kind: 'profile', username, playlistId };
    return { ...base, kind: 'profile', username };
  }

  return null;
}

// ── Scanning free text ──────────────────────────────────────────────────────

/** Every Riftn entity link in a block of text, in the order they appear. */
export function findDehubLinks(text?: string | null): DehubLinkMatch[] {
  if (!text) return [];

  const matches: DehubLinkMatch[] = [];
  const claimed: Array<[number, number]> = [];
  const isClaimed = (start: number) => claimed.some(([s, e]) => start >= s && start < e);

  // Pass 1 — whole URLs. The range is claimed whether or not it parsed, which
  // is the point: a URL on somebody else's host has already been judged, and
  // rule 1 above only holds if the bare-path pass cannot then match the
  // `/app/post/1` sitting inside `https://example.com/app/post/1` and card it
  // as ours. Claiming only successes let exactly that through.
  ABSOLUTE_URL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ABSOLUTE_URL_RE.exec(text)) !== null) {
    if (isClaimed(m.index)) continue;
    const parsed = parseDehubLink(m[0]);
    if (parsed) matches.push(parsed);
    claimed.push([m.index, m.index + m[0].length]);
  }

  // Pass 2 — bare in-app paths, which can only be ours. Anything inside a URL
  // pass 1 already saw is skipped.
  BARE_PATH_RE.lastIndex = 0;
  while ((m = BARE_PATH_RE.exec(text)) !== null) {
    if (isClaimed(m.index)) continue;
    const parsed = parseDehubLink(m[0]);
    if (parsed) {
      matches.push(parsed);
      claimed.push([m.index, m.index + parsed.raw.length]);
    }
  }

  return matches.sort((a, b) => text.indexOf(a.raw) - text.indexOf(b.raw));
}

/** The first Riftn entity link in a block of text, if any. */
export function findDehubLink(text?: string | null): DehubLinkMatch | null {
  return findDehubLinks(text)[0] ?? null;
}

export function hasDehubLink(text?: string | null): boolean {
  return findDehubLinks(text).length > 0;
}

/**
 * Remove matched URLs from text for display, because a card replaced them.
 * Display only — never send the result back to an API.
 */
export function stripDehubLinkMatches(
  text: string | null | undefined,
  matches: DehubLinkMatch[],
): string {
  if (!text) return text ?? '';
  return cutFromText(text, matches.map(match => match.raw));
}

/** Remove every Riftn entity URL from text for display. */
export function stripDehubLinks(text?: string | null): string {
  if (!text) return text ?? '';
  return stripDehubLinkMatches(text, findDehubLinks(text));
}

/** Human label for a link kind — used by share sheets and fallback chips. */
export function dehubLinkLabel(kind: DehubLinkKind): string {
  if (kind === 'skill') return i18n.t('copy.b3b61e24c8f8', { defaultValue: 'User skills' });
  return i18n.t(`dehubLinks.kind.${kind}`, { defaultValue: i18n.t('dehubLinks.kind.link') });
}

/** Share origin — the same host the web app builds links on. */
export const SHARE_ORIGIN = 'https://riftn.com';

// An old dehub.io address (bare or www, with or without https://). Subdomains
// such as staging.dehub.io and emails at dehub.io are left alone.
const OLD_HOST_RE = /(^|[^\w.@/-]|https?:\/\/)(?:www\.)?dehub\.io(?![\w-]|\.\w)/gi;

/**
 * One-line previews (the chat list) show old dehub.io links as riftn.com,
 * where they now open. Display only: the message itself is not changed.
 */
export function previewLinks(text: string): string {
  return text.replace(OLD_HOST_RE, (_m, before: string) => `${before}riftn.com`);
}
