import { BADGE_CAP_SCALE, BASELINE_BELOW_MIDDLE, CAP_HEIGHT } from "./nameBadgeLayout";
import { RIFTN_GOLD_BADGE } from './riftnGoldBadge';
import env from "../config/env";
import { LIGHT_BADGE_IMAGES } from "./light-badge-artwork";
import { badgeHoverArt } from "./badgeHoverArt";
import { Image, Platform } from "react-native";
import { ASSISTANT_ADDRESS, ASSISTANT_USERNAME, isAssistantAddress } from "./assistant";
import { shareWithRef } from "./shareRef";
import { cdnImage } from "./cdnImage";
import { overrideTierNameFor } from "./badgeOverrides";
import { hasHlsFailed, isHlsUrl } from "./hls-fallback";

/**
 * Default avatar request size, in CSS points. Every avatar in this app renders
 * between 20pt (comment rows) and 44pt (feed card header), so a single default
 * covers all 60-odd call sites; the larger ones (profile header, user sheet)
 * pass their own. See libs/cdnImage.ts for why sizing is opt-in everywhere else.
 */
const DEFAULT_AVATAR_PT = 48;

/**
 * True for a value that already addresses an image somewhere other than a
 * stored Riftn avatar path — a full URL, an in-memory preview, or an inline
 * payload.
 *
 * These have to be left alone. The flattening below is deliberate for stored
 * paths, which arrive in two shapes (`avatars/0x….jpg` and
 * `statics/avatars/0x….jpeg`) that both resolve under `/avatars/` on the CDN —
 * measured, the `statics/` prefix 403s and the flattened form 200s. But applied
 * to an absolute URL it keeps only the last segment and re-bases it onto our
 * CDN, so a Supabase Storage avatar becomes
 * `…/avatars/johncena.png` (403). It renders as a broken image.
 */
function isAlreadyAddressable(url: string): boolean {
  return /^(https?:|data:|file:)/i.test(url);
}

/**
 * The hosts that serve our API. `api.dehub.io` is here as a literal as well as
 * whatever `API_URL` points at, so a staging or LAN build still recognises a
 * production URL that came back in a payload.
 */
const API_HOSTS = [
  (env.API_URL ?? "").replace(/^https?:\/\//i, "").split("/")[0].toLowerCase(),
  "api.dehub.io",
].filter(Boolean);

/**
 * True for an absolute URL that addresses an avatar on our own API host.
 *
 * **The API does not serve avatar files — it 404s them**, and several endpoints
 * hand the avatar out as a URL on that host anyway: the backend prefixes
 * `DEFAULT_DOMAIN` onto the stored path in `livechat`'s sender lookup and in
 * the comment `writor` mapping, so public chat arrives holding
 * `https://api.dehub.io/avatars/0x….jpg`. Measured against production
 * 2026-09-07: every one of those 404s, and the same file under
 * `dehubcdn…/avatars/` returns 200. Only the CDN has the objects.
 *
 * So these are NOT addressable and must be pulled back onto the CDN, which is
 * what web's `buildAvatarSourceUrl` has always done. A `statics/` prefix comes
 * off on the way, same as for a stored path.
 */
// Built once: these run for every avatar and cover a list row draws.
const API_PROFILE_IMAGE_PATH = {
  avatars: /^(?:statics\/)?avatars\/[^/]+$/i,
  covers: /^(?:statics\/)?covers\/[^/]+$/i,
};

function apiHostedProfileImage(url: string, folder: 'avatars' | 'covers'): boolean {
  const match = /^https?:\/\/([^/?#]+)\/([^?#]*)/i.exec(url);
  if (!match) return false;
  if (!API_HOSTS.includes(match[1].toLowerCase())) return false;
  return API_PROFILE_IMAGE_PATH[folder].test(match[2]);
}

/**
 * A `blob:` URL only means anything inside the browser session that minted it,
 * so one that reached the database is dead for every other viewer and on every
 * native client — there is nothing to fetch and no size to ask for. Treat it as
 * "no avatar" so callers fall through to their initial/placeholder instead of
 * showing an empty frame.
 *
 * `space_participants` still carries one of these from the 2026-08-19 town
 * hall; `persistableAvatar` below stops new ones being written.
 */
function isDeadPreview(url: string): boolean {
  return /^blob:/i.test(url);
}

/**
 * Strip a value that must never be persisted for other people to render: an
 * optimistic `blob:` preview, a `data:` payload, or a `file://` path that only
 * exists on this handset. `user.avatarImageUrl` holds one of these for a few
 * seconds after a picture change, and any write that happens in that window
 * pins a permanently dead image onto a row everyone else reads — which is how
 * a stage participant ended up with a `blob:` avatar.
 *
 * Mobile counterpart of web's `persistableAvatar()` in `StageContext`
 * (dehubweb #357).
 */
export function persistableAvatar(url: string | undefined | null): string | null {
  if (!url) return null;
  return /^(blob:|data:|file:)/i.test(url) ? null : url;
}

/**
 * The assistant's own avatar file. Compiled once: getAvatarUrl runs for every
 * avatar in every list row on every render, and building this pattern there
 * meant a fresh regex compile per avatar.
 */
const ASSISTANT_AVATAR_FILE = new RegExp(`^${ASSISTANT_ADDRESS}(?:-[a-f0-9]+)?\\.(?:jpe?g|png|webp)$`, "i");

export function getAvatarUrl(
  url: string | undefined | null,
  /** Rendered size in CSS points. Pass 0 for the untouched original. */
  sizePt: number = DEFAULT_AVATAR_PT,
): string {
  if (!url) return "default-avatar"; // handled by Image source resolver with local asset mapping
  if (isDeadPreview(url)) return "default-avatar";
  const avatarFile = url.split(/[?#]/)[0].split("/").pop() || "";
  if (ASSISTANT_AVATAR_FILE.test(avatarFile)) {
    return Image.resolveAssetSource(require("../assets/web-icons/ai-assistant-avatar.png")).uri;
  }
  // Already a URL: hand it to cdnImage as-is. cdnImage only rewrites our own
  // CDN prefixes, so a third-party host passes through untouched and one of
  // ours still gets sized. An avatar addressed on the API host is the one
  // exception — it falls through to the flattening below, which is where it
  // resolves.
  if (isAlreadyAddressable(url) && !apiHostedProfileImage(url, 'avatars')) {
    return cdnImage(url, { width: sizePt });
  }
  const fileName = url.split("/").pop();
  const base = `${env.CDN_BASE_URL}/avatars/${fileName}`;
  return cdnImage(base, { width: sizePt });
}

/**
 * The wallet's own picture on the CDN, which the backend keeps at a fixed name
 * (`avatars/<wallet>.jpg`, `.webp` when the picture is animated) beside every
 * revision. A row that stored no picture, or one that went stale, still finds
 * the person's current face here. Same file web's buildAvatarCdnFallbackUrl
 * falls back to.
 *
 * @param storedPath What the row stored, if anything: its extension picks
 *   between the still and the animated file.
 */
export function getWalletAvatarUrl(
  address: string | undefined | null,
  sizePt: number = DEFAULT_AVATAR_PT,
  storedPath?: string | null,
): string | null {
  if (!address || !/^0x[0-9a-f]{40}$/i.test(address)) return null;
  if (isAssistantAddress(address)) {
    return Image.resolveAssetSource(require("../assets/web-icons/ai-assistant-avatar.png")).uri;
  }
  const ext = /\.webp(?:[?#]|$)/i.test(storedPath || "") ? "webp" : "jpg";
  return cdnImage(`${env.CDN_BASE_URL}/avatars/${address.toLowerCase()}.${ext}`, { width: sizePt });
}

/**
 * Avatar props for a row that stored a picture at the time (a stage seat, a
 * stage host): the stored picture, then the wallet's own, then the initial.
 * Spread onto <Avatar>. A row that stored nothing goes straight to the wallet's
 * picture rather than to the initial, since the person may well have one now.
 */
export function storedAvatarSources(
  stored: string | undefined | null,
  address: string | undefined | null,
  sizePt: number = DEFAULT_AVATAR_PT,
): { uri: string | null; fallbackUri: string | null } {
  const wallet = getWalletAvatarUrl(address, sizePt, stored);
  const primary = stored ? getAvatarUrl(stored, sizePt) : null;
  return primary && primary !== "default-avatar"
    ? { uri: primary, fallbackUri: wallet }
    : { uri: wallet, fallbackUri: null };
}

/**
 * What getCoverUrl and resolveThumbnail answer when there is no picture.
 *
 * A sentinel, not a URL: the profile headers match on it and swap in a bundled
 * asset. Anything that hands it straight to an <Image> gets a thrown
 * "no scheme was found for default-banner" and an element that paints nothing,
 * so a caller that cannot make that swap must compare against this and treat it
 * as "no picture".
 */
export const DEFAULT_BANNER_SENTINEL = "default-banner";

export function getCoverUrl(
  url: string | undefined | null,
  /** Rendered width in CSS points. Omit for the untouched original. */
  widthPt?: number,
): string {
  if (!url) return DEFAULT_BANNER_SENTINEL;
  // Same trap as getAvatarUrl: an absolute URL must not be reduced to its last
  // path segment and re-based onto our CDN.
  if (isAlreadyAddressable(url) && !apiHostedProfileImage(url, 'covers')) return cdnImage(url, { width: widthPt });
  const fileName = url.split("/").pop();
  return cdnImage(`${env.CDN_BASE_URL}/covers/${fileName}`, { width: widthPt });
}

export function buildCdnPath(path?: string | null): string | undefined {
  if (!path) return undefined;
  return `${env.CDN_BASE_URL}/${path.replace(/^\/+/, '')}`;
}

// Build standard video URL from tokenId (supports number | string). Returns undefined if invalid.
export function getVideoUrl(tokenId?: string | number | null): string | undefined {
  if (tokenId === null || tokenId === undefined) return undefined;
  const id = typeof tokenId === 'number' ? tokenId.toString() : tokenId.trim();
  if (!id) return undefined;
  return `${env.CDN_BASE_URL}/videos/${id}.mp4`;
}

/**
 * What a post's video player loads: the adaptive HLS ladder when the API sent
 * one, otherwise the MP4. `hlsUrl` is a bucket key like `videoUrl`, and only
 * comes on public posts with a rendition ready, so old and gated posts keep
 * the MP4. The MP4 stays the download and the fallback once a ladder fails
 * (libs/hls-fallback).
 *
 * Players and their sessions are keyed by this string, so every surface that
 * plays or hands off the same post has to go through here.
 */
export function getPlaybackUrl(
  post: { tokenId?: string | number | null; hlsUrl?: string | null } | null | undefined,
): string | undefined {
  const key = post?.hlsUrl?.trim();
  // Not a manifest: expo-video would not play it as HLS, and it could never be retired.
  const hls = key && isHlsUrl(key) ? (/^https?:\/\//i.test(key) ? key : buildCdnPath(key)) : undefined;
  if (hls && !hasHlsFailed(hls)) return hls;
  return getVideoUrl(post?.tokenId);
}

export function getShortsThumbnailUrl(
  tokenId?: string | number | null,
  /** Rendered width in CSS points. Omit for the untouched original. */
  widthPt?: number,
): string | undefined {
  if (tokenId === null || tokenId === undefined) return undefined;
  const id = typeof tokenId === 'number' ? tokenId.toString() : tokenId.trim();
  if (!id) return undefined;
  return cdnImage(`${env.CDN_BASE_URL}/shorts/${id}.jpg`, { width: widthPt });
}

export function getPreviewUrl(tokenId?: string | number | null): string | undefined {
  if (tokenId === null || tokenId === undefined) return undefined;
  const id = typeof tokenId === 'number' ? tokenId.toString() : tokenId.trim();
  if (!id) return undefined;
  return `${env.CDN_BASE_URL}/previews/${id}.mp4`;
}

/**
 * Returns `string`, not `string | undefined`. Both branches provably produce a
 * string — the signature said otherwise, and until now nothing caught it
 * because FeedCard's thumbnail chain also contained bare `any` returns, and one
 * `any` in a union collapses the whole union to `any`. Removing those (they are
 * now routed through cdnImage) made the phantom `undefined` visible.
 */
export function resolveThumbnail(
  obj: Record<string, any>,
  /** Rendered width in CSS points. Omit for the untouched original. */
  widthPt?: number,
): string {
  const raw = obj.thumbnail || obj.thumbnailUrl || obj.imageUrl;
  if (!raw) return DEFAULT_BANNER_SENTINEL;
  return cdnImage(`${env.CDN_BASE_URL}/${raw}`, { width: widthPt });
}

const baseUrlWithoutSlash = (env.CDN_BASE_URL ?? "").replace(/\/+$/, "");

/**
 * Generic image URL builder.
 *
 * `width` is a request for a resized image, and it is now honoured. It used to
 * be accepted and thrown away: the CDN branch that appended `?w=&h=` was
 * commented out, so the two call sites that ask for 640x360 thumbnails
 * (Home/FeedCard, Home/CompactVideoCard) were served full-resolution originals
 * — which is the whole reason feed scrolling pulled megabytes it did not need.
 *
 * `width` is in CSS POINTS, not pixels; DPR is applied inside cdnImage. `height`
 * is accepted for call-site compatibility and intentionally unused — Cloudflare
 * preserves aspect ratio from width alone, and passing both would crop.
 */
const LOCAL_URI = /^(file|content|ph|assets-library|data|blob):/i;

export function getImageUrl(
  url: string,
  width?: number,
  _height?: number
): string {
  if (!url) return "";
  // A picture still on the phone (the composer's preview) is drawn as it is.
  if (LOCAL_URI.test(url)) return url;
  // Everything before the first colon, read without splitting the whole URL
  // into arrays (this runs for every thumbnail a feed card draws).
  const colon = url.indexOf(":");
  const protocol = colon === -1 ? url : url.slice(0, colon);
  // Already absolute (external host, or an already-built CDN URL): cdnImage
  // decides for itself whether it owns that host.
  if (protocol === "http" || protocol === "https") return cdnImage(url, { width });
  // A live's frame is stored in its own folder (live/thumbnails/<id>.jpg),
  // not under images/. Folding it into images/ asked for a file that isn't
  // there, so every past live showed a black tile.
  if (url.startsWith("live/")) return cdnImage(`${baseUrlWithoutSlash}/${url}`, { width });
  const fileName = url.split("/").pop();
  return cdnImage(`${baseUrlWithoutSlash}/images/${fileName}`, { width });
}

/**
 * Extract file extension from an API path.
 * Preserves original extension including .octet-stream, .gif, .jpeg, etc.
 */
export function getExtension(path: string): string {
  const match = path.split(/[?#]/, 1)[0].match(/\.([a-zA-Z0-9-]+)$/);
  if (!match) return 'jpg';
  return match[1].toLowerCase();
}

/**
 * Build canonical image URL: cdn/images/{tokenId}.{ext}
 * API returns paths like "images/2008.jpg" or "nfts/images/61.jpeg"
 * We normalize to: CDN_BASE_URL/images/{tokenId}.{ext}
 */
export function buildImageUrl(
  tokenId: number | string,
  apiImagePath: string | undefined | null,
  /** Rendered width in CSS points. Omit for the untouched original. */
  widthPt?: number,
): string {
  if (!apiImagePath) return '';
  if (apiImagePath.startsWith('http')) return cdnImage(apiImagePath, { width: widthPt });
  // A changed cover lands on a fresh key (images/{tokenId}-{uuid}.jpg) so no
  // cache in front of the bucket can keep serving the old one. Read it as-is.
  // A short's cover and a live's frame have folders of their own, too.
  if (/^(images|shorts|live)\//.test(apiImagePath)) return cdnImage(`${baseUrlWithoutSlash}/${apiImagePath}`, { width: widthPt });
  const ext = getExtension(apiImagePath);
  return cdnImage(`${baseUrlWithoutSlash}/images/${tokenId}.${ext}`, { width: widthPt });
}

// API image URL builders (for signed feed images) ---------------------------
export function getImageUrlApi(
  tokenId: string | number,
  address?: string,
  width?: number,
  height?: number
): string {
  const base = env.API_URL?.replace(/\/+$/, "") || "";
  const q = width && height ? `&w=${width}&h=${height}` : "";
  const addr = address ? String(address) : "";
  return `${base}/nfts/images/${+tokenId}?address=${encodeURIComponent(addr)}${q}`;
}

export function getImageUrlApiSimple(url: string): string {
  const base = env.API_URL?.replace(/\/+$/, "") || "";
  const path = url?.replace(/^\/+/, "");
  return `${base}/${path}`;
}

/**
 * Multi-image posts: cdn/feed-images/{filename}, resized. Mirrors web's
 * buildFeedImageUrls. These used to go through getImageUrlApiSimple — the raw
 * API origin — which served full-resolution originals with no resize and no
 * CDN cache: the exact cost the width plumbing above exists to avoid.
 */
export function buildFeedImageUrls(
  apiImageUrls: string[] | undefined | null,
  /** Rendered width in CSS points; DPR is applied inside cdnImage. */
  widthPt?: number,
): string[] {
  if (!apiImageUrls?.length) return [];
  return apiImageUrls.map((imgUrl) => {
    if (!imgUrl) return "";
    if (LOCAL_URI.test(imgUrl)) return imgUrl;
    if (imgUrl.startsWith("http")) return cdnImage(imgUrl, { width: widthPt });
    const filename = imgUrl.split("/").pop() || "";
    return filename
      ? cdnImage(`${baseUrlWithoutSlash}/feed-images/${filename}`, { width: widthPt })
      : imgUrl;
  });
}

/** Resolve a relative audio path (e.g. "feed-audio/123-audio.audio") to a full CDN URL */
export function getAudioUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  const path = url.replace(/^\/+/, "");
  return `${baseUrlWithoutSlash}/${path}`;
}

// Badge utilities ---------------------------------------------------------
//
// The ladder is pegged in DOLLARS, not in DHB. The table below is what each
// tier costs at `BADGE_PRICE_ANCHOR` ($0.001, which is also the price DHB is
// currently pinned to); the DHB requirement at any other price is that
// reference scaled by `anchor / price`. Megalodon stays about $50,000 of DHB
// whatever the token is worth — flat amounts would have closed the top of the
// ladder to everyone not already on it the moment DHB appreciated.
//
// Two limits on the scale: capped at 1, so a price below the anchor never
// demands MORE than the published numbers, and rounded to two significant
// figures so the ladder steps rather than chasing ticks.
//
// A tier once earned is not taken back by the price. `BadgeLock` — served by
// the API on the account row and on every feed item's `minterUser` — records
// the tier a holder reached and the DHB it cost them; they keep it while their
// balance covers that number.
//
// Mirror of web's `src/lib/staking-badges.ts` and the backend's
// `src/badge/badge-tiers.ts`. All three must agree: the app and the site draw
// the same badge, and the gateway prices its holder discount off the same tier.
interface BadgeDef {
  name: string;
  min: number; // DHB required at BADGE_PRICE_ANCHOR
}

// Ordered ascending by min threshold.
// Each amount is the *minimum* DHB holdings required for that badge at the
// anchor price. Users below the entry rung get NO badge.
const BADGE_LEVELS: BadgeDef[] = [
  { name: "Crab", min: 10_000 },
  { name: "Ghost Lobster", min: 25_000 },
  { name: "Piranha", min: 50_000 },
  { name: "Giant Tortoise", min: 100_000 },
  { name: "King Cobra", min: 250_000 },
  { name: "Octopus", min: 500_000 },
  { name: "Crocodile", min: 1_000_000 },
  { name: "Dolphin", min: 2_000_000 },
  { name: "Tiger Shark", min: 3_000_000 },
  { name: "Great White Shark", min: 5_000_000 },
  { name: "Killer Whale", min: 10_000_000 },
  { name: "Blue Whale", min: 25_000_000 },
  { name: "Megalodon", min: 50_000_000 },
];

/**
 * Tier names, lowest first. Mirrors web's `BADGE_ORDER` in
 * `src/lib/staking-badges.ts` — the index into this list is what
 * `libs/postQuota.ts` turns into a daily home-feed allowance, so the two lists
 * must stay in the same order.
 */
export const BADGE_ORDER: string[] = BADGE_LEVELS.map((b) => b.name);

/**
 * Tier names the ladder used to carry, mapped to the current ones.
 *
 * `Crocodite` and `Meglodon` were misspellings, fixed 2026-09-13; `Tortoise`
 * and `Cobra` were renamed Giant Tortoise and King Cobra on 2026-09-28. The
 * API stores tier names on rows that outlive the
 * deploy that wrote them — a holder's `badgeLock.tier` most of all. Every
 * match on this side fails CLOSED: `parseBadgeLock` returns undefined and the
 * holder loses a grandfathered tier, `BADGE_IMAGES` returns nothing and the
 * badge simply does not draw. A phone also updates on its own schedule, so
 * this side has to keep reading the old spelling long after the API stops
 * writing it.
 *
 * Mirrors `LEGACY_TIER_NAMES` in web's `src/lib/staking-badges.ts`.
 */
const LEGACY_TIER_NAMES: Record<string, string> = {
  Lobster: "Ghost Lobster",
  Crocodite: "Crocodile",
  Meglodon: "Megalodon",
  Tortoise: "Giant Tortoise",
  Cobra: "King Cobra",
};

/** The current spelling of a tier name, whatever spelling it arrived in. */
export function canonicalTierName(name: string): string;
export function canonicalTierName(name: string | null | undefined): string | undefined;
export function canonicalTierName(
  name: string | null | undefined,
): string | undefined {
  if (typeof name !== "string") return undefined;
  return LEGACY_TIER_NAMES[name] ?? name;
}

/** The DHB price, in USD, the reference ladder was written against. */
export const BADGE_PRICE_ANCHOR = 0.001;

/** Ceiling on the scale — the ladder is never harder than the reference. */
export const MAX_BADGE_SCALE = 1;

/** Floor on the scale, at a $1 token: Crab 10 DHB, Megalodon 50,000 DHB. */
export const MIN_BADGE_SCALE = 0.001;

/** Round to `digits` significant figures without the float drift of x/÷. */
function significant(value: number, digits: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  return Number(value.toPrecision(digits));
}

/**
 * The ladder scale a DHB price implies. An unreadable price returns 1 — the
 * reference ladder. A badge must never move because a price lookup failed.
 */
export function badgeScaleForPrice(
  price: number | string | null | undefined,
): number {
  const numeric = typeof price === "string" ? parseFloat(price) : price;
  if (typeof numeric !== "number" || !Number.isFinite(numeric) || numeric <= 0) {
    return MAX_BADGE_SCALE;
  }
  const raw = significant(BADGE_PRICE_ANCHOR / numeric, 2);
  return Math.min(MAX_BADGE_SCALE, Math.max(MIN_BADGE_SCALE, raw));
}

/**
 * The scale used when a caller passes none.
 *
 * `getBadgeName` is called from feed mappers and quota maths with no hook in
 * reach, so the scale has to be readable without one. `useBadgeLadderSync`
 * publishes it; until then this is the reference ladder.
 */
let activeScale = MAX_BADGE_SCALE;

export function activeBadgeScale(): number {
  return activeScale;
}

export function setActiveBadgeScale(scale: number): number {
  const clamped = Math.min(MAX_BADGE_SCALE, Math.max(MIN_BADGE_SCALE, scale));
  activeScale = Number.isFinite(clamped) ? clamped : MAX_BADGE_SCALE;
  return activeScale;
}

const ladderCache = new Map<number, BadgeDef[]>();

/**
 * The live ladder: what each tier costs in DHB at `scale`.
 *
 * Thresholds are rounded to three significant figures so they read as prices,
 * then forced strictly ascending — a ladder that collapsed two tiers would
 * hand the lower one the higher one's allowance.
 */
export function badgeThresholds(scale: number = activeScale): BadgeDef[] {
  const key = Number.isFinite(scale) ? scale : MAX_BADGE_SCALE;
  const cached = ladderCache.get(key);
  if (cached) return cached;

  let previous = 0;
  const ladder = BADGE_LEVELS.map((level) => {
    const min = Math.max(1, previous + 1, significant(level.min * key, 3));
    previous = min;
    return { name: level.name, min };
  });

  if (ladderCache.size > 32) ladderCache.clear();
  ladderCache.set(key, ladder);
  return ladder;
}

/** DHB needed for `tier` at `scale`, or undefined for an unknown tier name. */
export function badgeThreshold(
  tier: string | null | undefined,
  scale: number = activeScale,
): number | undefined {
  if (!tier) return undefined;
  return badgeThresholds(scale).find((b) => b.name === canonicalTierName(tier))?.min;
}

/**
 * A tier a holder has already earned, and what it cost them.
 * Written by the API; tier up only, requirement down only.
 */
export interface BadgeLock {
  tier: string;
  requirement: number;
}

/** Everything other than the balance that decides which badge is drawn. */
export interface BadgeContext {
  scale?: number;
  lock?: BadgeLock | null;
  /** Checked against the grant table before the ladder is consulted. */
  username?: string | null;
}

/**
 * Read a lock out of an API payload. Anything malformed resolves to undefined
 * rather than throwing — a bad lock should cost a holder their grandfathering,
 * not the screen it rode in on.
 */
export function parseBadgeLock(raw: unknown): BadgeLock | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { tier, requirement } = raw as { tier?: unknown; requirement?: unknown };
  if (typeof tier !== "string") return undefined;
  // Locks written before the spelling fix still say Crocodite/Meglodon.
  const name = canonicalTierName(tier);
  if (BADGE_ORDER.indexOf(name) < 0) return undefined;
  const amount =
    typeof requirement === "string" ? parseFloat(requirement) : requirement;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return undefined;
  }
  return { tier: name, requirement: amount };
}

/** The tier a balance earns outright on the ladder at `scale`. */
function earnedTier(amount: number, scale: number): string | undefined {
  let matched: string | undefined;
  for (const badge of badgeThresholds(scale)) {
    if (amount >= badge.min) matched = badge.name;
    else break;
  }
  return matched;
}

/**
 * Get badge name for a given staking/holdings amount.
 *
 * A granted username sets a floor, including when no balance is available.
 * A higher earned or grandfathered badge still wins. Otherwise: the highest
 * badge the holder qualifies for on the live ladder, or
 * the tier their lock grandfathers if that is higher. Undefined below the
 * entry rung.
 */
export function getBadgeName(
  stakingAmount: number | string,
  context?: BadgeContext,
): string | undefined {
  const granted = overrideTierNameFor(context?.username);

  const amt =
    typeof stakingAmount === "string"
      ? parseFloat(stakingAmount)
      : stakingAmount;
  if (!Number.isFinite(amt)) return granted;

  const scale = context?.scale ?? activeScale;
  const earned = earnedTier(amt, scale);

  // A tier already earned is not taken back by the ladder moving under it —
  // only by the holder falling below what it cost them.
  const lock = parseBadgeLock(context?.lock);
  const locked = lock && amt >= lock.requirement ? lock.tier : undefined;

  const earnedIndex = earned ? BADGE_ORDER.indexOf(earned) : -1;
  const lockedIndex = locked ? BADGE_ORDER.indexOf(locked) : -1;
  const highestEarned = lockedIndex > earnedIndex ? locked : earned;
  const grantedIndex = granted ? BADGE_ORDER.indexOf(granted) : -1;
  return grantedIndex > Math.max(earnedIndex, lockedIndex) ? granted : highestEarned;
}

// Preload badge images (static requires; dynamic requires not supported by Metro)


/**
 * The assistant wears the gold Megalodon as artwork only. It is kept out of
 * the tier rules, so its votes, views and allowances stay at what it holds.
 */
function wearsGoldBadge(holder?: string | null): boolean {
  const id = holder?.trim().replace(/^@/, '').toLowerCase();
  return id === ASSISTANT_USERNAME || isAssistantAddress(id);
}

function holderImage(tier: string, username?: string | null) {
  return tier === 'Megalodon' && username?.trim().replace(/^@/, '').toLowerCase() === 'riftn'
    ? RIFTN_GOLD_BADGE : BADGE_IMAGES[tier];
}

const BADGE_IMAGES: Record<string, number> = {
  "Giant Tortoise": require("../assets/badges/Giant Tortoise.png"),
  Crab: require("../assets/badges/Crab.png"),
  Piranha: require("../assets/badges/Piranha.png"),
  "Ghost Lobster": require("../assets/badges/Ghost Lobster.png"),
  Octopus: require("../assets/badges/Octopus.png"),
  "King Cobra": require("../assets/badges/King Cobra.png"),
  Crocodile: require("../assets/badges/Crocodile.png"),
  Dolphin: require("../assets/badges/Dolphin.png"),
  "Tiger Shark": require("../assets/badges/Tiger Shark.png"),
  "Great White Shark": require("../assets/badges/Great White Shark.png"),
  "Killer Whale": require("../assets/badges/Killer Whale.png"),
  "Blue Whale": require("../assets/badges/Blue Whale.png"),
  Megalodon: require("../assets/badges/Megalodon.png"),
};

const BADGE_OPTICS: Record<string, { left: number; top: number; right: number; bottom: number }> = {
  "Crab": { left: 9, top: 16, right: 120, bottom: 118 },
  "Ghost Lobster": { left: 16, top: 14, right: 112, bottom: 111 },
  "Piranha": { left: 7, top: 11, right: 120, bottom: 119 },
  "Giant Tortoise": { left: 8, top: 16, right: 119, bottom: 114 },
  "King Cobra": { left: 15, top: 8, right: 111, bottom: 119 },
  "Octopus": { left: 10, top: 14, right: 118, bottom: 120 },
  "Crocodile": { left: 8, top: 12, right: 121, bottom: 117 },
  "Dolphin": { left: 15, top: 12, right: 111, bottom: 120 },
  "Tiger Shark": { left: 8, top: 15, right: 120, bottom: 120 },
  "Killer Whale": { left: 19, top: 17, right: 109, bottom: 121 },
  "Great White Shark": { left: 8, top: 13, right: 121, bottom: 120 },
  "Blue Whale": { left: 7, top: 13, right: 119, bottom: 121 },
  "Megalodon": { left: 11, top: 15, right: 117, bottom: 117 },
};

/**
 * The tier an artwork belongs to, dark or light. Looked up from a table built
 * once, in the same order the stills are listed above, instead of walking the
 * list for every badge beside every name on every render.
 */
const BADGE_TIER_BY_SOURCE = new Map<number, string>();
for (const name of Object.keys(BADGE_IMAGES)) {
  for (const source of [BADGE_IMAGES[name], LIGHT_BADGE_IMAGES[name]]) {
    if (!BADGE_TIER_BY_SOURCE.has(source)) BADGE_TIER_BY_SOURCE.set(source, name);
  }
}
const badgeTierOf = (source: number): string | undefined => BADGE_TIER_BY_SOURCE.get(source);

// The rows each still visibly starts and ends on, measured one by one: the
// first and last rows at least an eighth as wide as the artwork, so a lone
// whisker or claw point does not count. Beside a name the last row sits on the
// name's baseline and the distance between the two is the same for every tier,
// so badges line up along the bottom and read as one size. Keep the posters'
// rows aligned with `badgeInk` on the web.
const BADGE_INK: Record<string, readonly [number, number]> = {
  "Crab": [16, 116], "Ghost Lobster": [14, 111], "Piranha": [12, 118], "Giant Tortoise": [18, 113],
  "King Cobra": [8, 119], "Octopus": [15, 120], "Crocodile": [16, 117], "Dolphin": [13, 118],
  "Tiger Shark": [17, 117], "Killer Whale": [18, 119], "Great White Shark": [15, 118],
  "Blue Whale": [13, 117], "Megalodon": [17, 115],
};
const GOLD_INK = [4, 119] as const;

// At compact sizes the source artwork's narrowest transparent edge is less
// than one rendered point. Keep a full point of protected internal space so
// anti-aliased details cannot be sampled against the image boundary. Padding
// expands the outer box while preserving the artwork's rendered size.
const BADGE_ARTWORK_GUTTER = 1;

/** Visible sizes shared by the tier, streamer, supporter and category badges. */
export const PROFILE_BADGE_SIZE = 18;
export const PINNED_BADGE_SIZE = 13;

/** Twitter-style size, spacing, and artwork-baseline alignment. */
export function getBadgeOpticalStyle(
  source: number,
  size: number,
  verticalOffset = 0,
  textLineHeight = size * 1.4,
  artworkBounds?: { left: number; top: number; right: number; bottom: number },
  artworkInk?: readonly [number, number],
  placement: "baseline" | "center" = "baseline",
) {
  const tier = badgeTierOf(source);
  const gold = source === RIFTN_GOLD_BADGE;
  const optics = gold ? { left: 1, top: 1, right: 127, bottom: 123 } : artworkBounds ?? (tier ? BADGE_OPTICS[tier] : undefined);
  const bounds = optics ?? { left: 0, top: 0, right: 128, bottom: 128 };
  const [inkTop, inkBottom] = (gold ? GOLD_INK : artworkInk ?? (!artworkBounds && tier ? BADGE_INK[tier] : undefined)) ?? [bounds.top, bounds.bottom];
  // Manrope uses a 0.72em cap height; inline artwork is 1.27x it (+10%, +10%
  // on 2026-11-04, +5% on 2026-11-05). The baseline maths below uses the same
  // bounds, so every tier lands its last visible row on the name's baseline.
  // Beside a name the visible rows fill that height; in a centred row of
  // badges the whole silhouette does.
  const renderedSize = placement === "center"
    ? size * 128 / (bounds.bottom - bounds.top)
    : size * CAP_HEIGHT * BADGE_CAP_SCALE * 128 / (inkBottom - inkTop);
  const outerSize = renderedSize + BADGE_ARTWORK_GUTTER * 2;
  // Web sits the visible check on the text baseline. Native centres the
  // font's ascent+descent block inside whatever line box the Text has, so the
  // baseline lies a fixed fraction of the font size below the box's centre
  // (Manrope: (ascent - descent) / 2 = 0.383em), independent of the line height.
  // Centre the image in the row, then move only its pixels so the artwork's
  // measured bottom edge finishes on that baseline. A flex baseline on the
  // oversized image would change the name row's height and push the username.
  const baselineBelowCentre = size * BASELINE_BELOW_MIDDLE;
  const artworkBottomBelowCentre =
    -outerSize / 2 +
    BADGE_ARTWORK_GUTTER +
    renderedSize * inkBottom / 128;
  // In a row of badges, center the visible bounds, including any tips.
  const translateY = placement === "baseline"
    ? baselineBelowCentre - artworkBottomBelowCentre
    : renderedSize * (128 - bounds.top - bounds.bottom) / 256;
  const verticalMargin = Math.min(0, (textLineHeight - outerSize) / 2);
  return {
    width: outerSize,
    height: outerSize,
    padding: BADGE_ARTWORK_GUTTER,
    marginLeft: -BADGE_ARTWORK_GUTTER - renderedSize * bounds.left / 128,
    marginRight: -BADGE_ARTWORK_GUTTER - renderedSize * (128 - bounds.right) / 128,
    marginTop: verticalMargin,
    marginBottom: verticalMargin,
    alignSelf: "center" as const,
    transform: [{ translateY: translateY + verticalOffset }],
  };
}

/**
 * A badge placed inline inside a <Text> run. Native text lays an inline view's
 * bottom edge on the baseline, so move the artwork until the tier's last
 * visible row meets that edge, instead of centring it on the line box.
 */
export function getInlineBadgeOpticalStyle(source: number, size: number, drawsPoster = true) {
  const tier = badgeTierOf(source);
  // BadgeArtwork draws the hover poster; a plain image draws the original still.
  const art = !drawsPoster || tier === "Killer Whale" ? undefined : badgeHoverArt(tier);
  const bounds = source === RIFTN_GOLD_BADGE ? { left: 1, top: 1, right: 127, bottom: 123 } : art?.posterBounds ?? (tier ? BADGE_OPTICS[tier] : undefined) ?? { left: 0, top: 0, right: 128, bottom: 128 };
  const inkBottom = (source === RIFTN_GOLD_BADGE ? GOLD_INK : art?.posterInk ?? (tier ? BADGE_INK[tier] : undefined))?.[1] ?? bounds.bottom;
  const style = getBadgeOpticalStyle(source, size, 0, size, art?.posterBounds, art?.posterInk);
  const rendered = style.height - 2 * style.padding;
  return {
    ...style,
    marginTop: 0,
    marginBottom: 0,
    alignSelf: undefined,
    transform: [{ translateY: style.height - style.padding - rendered * inkBottom / 128 }],
  };
}

/** Profile rows supply their own gap and center every badge on the same line. */
export function getProfileBadgeStyle(source: number, height = PROFILE_BADGE_SIZE, lineHeight = 30) {
  const tier = badgeTierOf(source);
  const art = tier === "Killer Whale" ? undefined : badgeHoverArt(tier);
  return getBadgeOpticalStyle(source, height, 0, lineHeight, art?.posterBounds, art?.posterInk, "center");
}

export function getBadgeHoverOpticalStyle(
  source: number,
  size: number,
  verticalOffset = 0,
  textLineHeight = size * 1.4,
) {
  const tier = badgeTierOf(source);
  const art = tier === "Killer Whale" ? undefined : badgeHoverArt(tier);
  return getBadgeOpticalStyle(source, size, verticalOffset, textLineHeight, art?.posterBounds, art?.posterInk);
}

// JPEG, not PNG. These are the placeholder cover strips behind a profile: they
// render into roughly 390x140pt, they carry no transparency (every one is
// rgb24), and they were shipping as 3000x1000 PNGs totalling 14.6 MB. Resized
// to 1200 wide and encoded to a >=40 dB luma PSNR floor they come to 0.84 MB.
const DEFAULT_BANNERS = [
  require("../assets/banners/1.jpg"),
  require("../assets/banners/2.jpg"),
  require("../assets/banners/3.jpg"),
  require("../assets/banners/4.jpg"),
  require("../assets/banners/5.jpg"),
  require("../assets/banners/6.jpg"),
  require("../assets/banners/7.jpg"),
  require("../assets/banners/8.jpg"),
  require("../assets/banners/9.jpg"),
  require("../assets/banners/10.jpg"),
  require("../assets/banners/11.jpg"),
];

export function getDefaultBanner(identifier: string = ""): number {
  if (!identifier) return DEFAULT_BANNERS[0];
  let hash = 0;
  for (let i = 0; i < identifier.length; i++) {
    hash = identifier.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % DEFAULT_BANNERS.length;
  return DEFAULT_BANNERS[index];
}

export function getBadgeUrl(
  stakingAmount: number | string,
  context?: BadgeContext,
): number | undefined {
  if (wearsGoldBadge(context?.username)) return RIFTN_GOLD_BADGE;
  const badge = getBadgeName(stakingAmount, context);
  return badge ? holderImage(badge, context?.username) : undefined;
}

/** The badge art for a tier name, for surfaces that already know the tier. */
export function badgeImage(tier: string | null | undefined, appearance: 'dark' | 'light' = 'dark'): number | undefined {
  const name = canonicalTierName(tier);
  return name ? (appearance === 'light' ? LIGHT_BADGE_IMAGES : BADGE_IMAGES)[name] : undefined;
}

/**
 * The badge fields of a comment you just wrote, read off your own account.
 *
 * An optimistic comment is built before the server answers, and without these
 * it drew with no badge until the thread reloaded and the real row arrived.
 */
export function selfBadgeFields(
  user: Record<string, any> | null | undefined,
): { badgeBalance?: number; badgeLock?: BadgeLock | null; hideBadgeAndBalance?: boolean } {
  if (!user) return {};
  return {
    badgeBalance: resolveBadgeBalance(user),
    badgeLock: resolveBadgeLock(user) ?? null,
    hideBadgeAndBalance: user.hideBadgeAndBalance === true,
  };
}

/**
 * The badge art for a user-like object — the balance and the lock read
 * together.
 *
 * Every card, chat row and leaderboard row used to write
 * `getBadgeUrl(resolveBadgeBalance(x))`, which finds the balance and misses
 * the lock. A grandfathered holder would then wear a lower badge on a feed
 * card than on their own profile. One call reads both.
 */
export function getBadgeUrlFor(
  userOrItem: Record<string, any> | null | undefined,
): number | undefined {
  // Someone who hides their badge hides it everywhere, whichever screen asks.
  if (userOrItem?.hideBadgeAndBalance === true) return undefined;
  return getBadgeUrl(resolveBadgeBalance(userOrItem), {
    lock: resolveBadgeLock(userOrItem),
    username: resolveBadgeUsername(userOrItem),
  });
}

/**
 * The handle to check the grant table against.
 *
 * Payloads disagree about where the handle lives — a chat row calls it
 * `sender_username`, a feed card nests it under `sender`, a leaderboard row
 * has it flat — so the grant only draws on some screens unless they are read
 * together in one place.
 */
export function resolveBadgeUsername(
  userOrItem: Record<string, any> | null | undefined,
): string | undefined {
  if (!userOrItem) return undefined;
  const candidate =
    userOrItem.username ??
    userOrItem.minterUsername ??
    userOrItem.sender_username ??
    userOrItem.senderUsername ??
    userOrItem.minterUser?.username ??
    userOrItem.sender?.username ??
    userOrItem.user?.username ??
    userOrItem.owner?.username;
  return typeof candidate === "string" && candidate ? candidate : undefined;
}

/** Where a holder sits on the ladder — the progress panel's data model. */
export interface BadgeStanding {
  tier?: string;
  image?: number;
  /** Index in `BADGE_ORDER`, -1 with no badge. */
  index: number;
  balance: number;
  currentThreshold: number;
  nextTier?: string;
  nextThreshold?: number;
  /** DHB still to buy for the next tier, 0 at the top. */
  remaining: number;
  /** Progress across the current tier, 0-1. 1 at the top. */
  progress: number;
  /** True when the tier is held on a lock rather than on the live ladder. */
  grandfathered: boolean;
}

/**
 * Resolve a holder's full standing.
 *
 * `progress` runs from the current rung to the next, not from zero — crawling
 * 2% of the way to Megalodon is not progress anyone can feel. Below the entry
 * rung it runs from zero to Crab.
 */
export function getBadgeStanding(
  badgeBalance: number | string | null | undefined,
  context?: BadgeContext,
): BadgeStanding {
  const scale = context?.scale ?? activeScale;
  const ladder = badgeThresholds(scale);
  const parsed =
    typeof badgeBalance === "string" ? parseFloat(badgeBalance) : badgeBalance;
  const balance =
    typeof parsed === "number" && Number.isFinite(parsed) ? Math.max(0, parsed) : 0;

  const tier = getBadgeName(balance, context);
  const index = tier ? BADGE_ORDER.indexOf(tier) : -1;
  const currentThreshold = index >= 0 ? ladder[index].min : ladder[0].min;
  const next = index + 1 < ladder.length ? ladder[index + 1] : undefined;

  const floor = index >= 0 ? currentThreshold : 0;
  const span = next ? next.min - floor : 0;
  const progress = next
    ? Math.min(1, Math.max(0, (balance - floor) / (span || 1)))
    : 1;

  const earned = earnedTier(balance, scale);
  const earnedIndex = earned ? BADGE_ORDER.indexOf(earned) : -1;

  return {
    tier,
    image: tier ? holderImage(tier, context?.username) : undefined,
    index,
    balance,
    currentThreshold,
    nextTier: next?.name,
    nextThreshold: next?.min,
    remaining: next ? Math.max(0, next.min - balance) : 0,
    progress,
    grandfathered: index >= 0 && index > earnedIndex,
  };
}

/**
 * Badge art for a tier named directly, rather than derived from a balance.
 *
 * Delegation talks in tier names — a slot lends "the Tiger Shark badge", and
 * the server says which one it granted — so those surfaces have a name in hand
 * and no balance to resolve it from. Mirrors web's `badgeImage`.
 */
export function badgeImageFor(tier: string | null | undefined): number | undefined {
  // The server names the granted tier, so this is the one lookup that reads a
  // name straight off a payload — old spellings included.
  const name = canonicalTierName(tier);
  return name ? BADGE_IMAGES[name] : undefined;
}

/**
 * Resolve the badge balance from a user-like object.
 * Prefers `badgeBalance` (backend-computed) over `stakedDHB` / `staked` / `minterStaked`.
 */
export function resolveBadgeBalance(
  userOrItem: Record<string, any> | null | undefined
): number {
  if (!userOrItem) return 0;
  // Prefer the explicit badgeBalance field from backend
  if (typeof userOrItem.badgeBalance === "number" && userOrItem.badgeBalance > 0)
    return userOrItem.badgeBalance;
  // Fallback chain: stakedDHB → staked → minterStaked → balanceData max staked
  if (typeof userOrItem.stakedDHB === "number" && userOrItem.stakedDHB > 0)
    return userOrItem.stakedDHB;
  if (typeof userOrItem.staked === "number" && userOrItem.staked > 0)
    return userOrItem.staked;
  if (typeof userOrItem.minterStaked === "number" && userOrItem.minterStaked > 0)
    return userOrItem.minterStaked;
  return 0;
}

/**
 * Resolve the grandfathered tier from a user-like object.
 *
 * Feed rows carry the author under `minterUser` / `author`, so look one level
 * down as well as at the top — the lock rides the same account row the balance
 * does, and a card that finds the balance but not the lock would draw a tier
 * the profile screen does not.
 */
export function resolveBadgeLock(
  userOrItem: Record<string, any> | null | undefined,
): BadgeLock | undefined {
  if (!userOrItem) return undefined;
  return (
    parseBadgeLock(userOrItem.badgeLock) ??
    parseBadgeLock(userOrItem.minterUser?.badgeLock) ??
    parseBadgeLock(userOrItem.author?.badgeLock)
  );
}

/** Generic share helper.
 * Provide an already formatted message; will include url param on iOS automatically.
 */
export async function shareProfile(url: string, message: string, kind = "profile") {
  if (!url || !message) return;
  try {
    await shareWithRef(
      Platform.select({
        // iOS adds the link itself, so keep it out of the text or it shows twice.
        ios: { message: message.split(url).join("").replace(/\s+/g, " ").trim(), url },
        default: { message },
      }) as any,
      undefined,
      kind,
    );
  } catch (e) {
    console.warn("[shareProfile] failed", e);
  }
}


export const Misc = {
  getAvatarUrl,
  getCoverUrl,
  buildCdnPath,
  resolveThumbnail,
  getImageUrl,
  getAudioUrl,
  getVideoUrl,
  getPlaybackUrl,
  getShortsThumbnailUrl,
  getPreviewUrl,
  getBadgeUrl,
  getBadgeName,
  badgeImage,
  badgeThresholds,
  getBadgeStanding,
  resolveBadgeBalance,
  resolveBadgeLock,
  resolveBadgeUsername,
  getDefaultBanner,
  getExtension,
  buildImageUrl,
  getImageUrlApi,
  getImageUrlApiSimple,
  shareProfile,
};
export default Misc;
