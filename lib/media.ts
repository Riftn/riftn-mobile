import { PixelRatio, Platform } from 'react-native';
import env from '../config/env';

/**
 * CDN URL construction, ported from the phone app's `libs/cdnImage.ts` +
 * `libs/misc.ts` and kept rule-for-rule identical so a poster that renders on
 * a phone renders here.
 *
 * The API returns media as bare relative paths — `videos/2581.mp4`,
 * `images/2581.jpg`, `avatars/0xabc….jpg` — which are meaningless until they
 * are joined onto the Spaces CDN origin. Every consumer must go through these
 * helpers rather than concatenating, because two of the rules below are easy to
 * get wrong and both fail silently.
 *
 * ── Rule 1: no width means no transform ──
 * A call that does not say how big the element is gets the original back, byte
 * for byte. Sizing is opt-in per call site, so a surface nobody has measured
 * cannot quietly lose quality.
 *
 * ── Rule 2: only our own CDN is rewritten ──
 * The Cloudflare zone allows the Spaces host as a remote source and nothing
 * else, so an `api.dehub.io` URL, a Supabase storage object (stage covers live
 * there) or an `i.imgur.com` channel logo (the IPTV playlist is full of them)
 * would 404 if it were rewritten. Those pass through untouched.
 *
 * ── The live dependency ──
 * These transform URLs only exist while the zone's Images -> Transformations
 * setting is on. If it is switched off they 404 rather than falling back to the
 * original, which is the same trade the other two clients already took.
 */

// The image resizer runs on `origin.dehub.io`, which skips the page worker in
// front of dehub.io (a London round trip per image before). Same as web and app.
const TRANSFORM_ORIGIN = 'https://origin.dehub.io';
const SPACES_HOST = 'dehubcdn.ams3.cdn.digitaloceanspaces.com';

const CDN_BASE = (env.CDN_BASE_URL || '').replace(/\/+$/, '');

function isOurCdn(url: string): boolean {
  return url.includes(SPACES_HOST) || (!!CDN_BASE && url.startsWith(CDN_BASE));
}

/** Already a full URL, or a local/bundled asset — either way, do not re-base it. */
function isAddressable(url: string): boolean {
  return /^(https?:|data:|file:|asset:)/i.test(url);
}

export interface CdnImageOptions {
  /** Rendered width in layout points. Omit for the untouched original. */
  width?: number;
  height?: number;
  fit?: 'cover' | 'contain' | 'scale-down';
  quality?: number;
}

/**
 * Route a CDN image through Cloudflare's resizer.
 *
 * `format=webp`, not `format=auto`: `auto` negotiates on the `Accept` header,
 * and native image loaders (Glide under `expo-image`) do not advertise AVIF the
 * way a browser does, so `auto` degrades to JPEG — most of the saving, none of
 * the certainty.
 */
export function cdnImage(url: string | null | undefined, opts: CdnImageOptions = {}): string {
  if (!url) return '';
  if (!opts.width) return url;
  if (!isOurCdn(url)) return url;

  // `PixelRatio` is 1 on nearly every Android TV panel (1080p rendered 1:1) and
  // 2 on a 4K device that reports a 1080p logical viewport, which is exactly
  // when a 2x asset is wanted. Capped at 2 so a mis-reporting panel cannot ask
  // the CDN for a 4x image nobody can see.
  const dpr = Math.min(PixelRatio.get() || 1, 2);
  const params = [
    `width=${Math.round(opts.width * dpr)}`,
    opts.height ? `height=${Math.round(opts.height * dpr)}` : null,
    `fit=${opts.fit ?? 'cover'}`,
    `quality=${opts.quality ?? 82}`,
    'format=webp',
  ]
    .filter(Boolean)
    .join(',');

  return `${TRANSFORM_ORIGIN}/cdn-cgi/image/${params}/${url}`;
}

/** Join a bare CDN-relative path (`images/2581.jpg`) onto the CDN origin. */
export function cdnPath(path: string | null | undefined): string {
  if (!path) return '';
  if (isAddressable(path)) return path;
  return `${CDN_BASE}/${path.replace(/^\/+/, '')}`;
}

/**
 * Poster for any feed item, in the order the API actually populates the fields.
 * Returns '' rather than a placeholder path so callers can branch on falsiness
 * — a TV card with a broken image URL is worse than one with no image.
 */
export function posterUrl(
  item: Record<string, any> | null | undefined,
  width?: number,
): string {
  if (!item) return '';
  const raw =
    item.thumbnail ||
    item.thumbnailUrl ||
    item.imageUrl ||
    (Array.isArray(item.imageUrls) ? item.imageUrls[0] : undefined);
  if (!raw) return '';
  return cdnImage(cdnPath(raw), { width });
}

export function avatarUrl(
  raw: string | null | undefined,
  size = 64,
): string {
  if (!raw) return '';
  // An absolute URL must not be reduced to its last path segment and re-based
  // onto our CDN — dicebear fallbacks and Supabase-hosted avatars both arrive
  // absolute, and re-basing them 404s every one.
  if (isAddressable(raw)) return cdnImage(raw, { width: size });
  const fileName = raw.split('/').pop();
  return cdnImage(`${CDN_BASE}/avatars/${fileName}`, { width: size });
}

/** Full-quality video for a minted post. */
export function videoUrl(tokenId: string | number | null | undefined): string {
  if (tokenId === null || tokenId === undefined) return '';
  const id = String(tokenId).trim();
  return id ? `${CDN_BASE}/videos/${id}.mp4` : '';
}

/**
 * What a post plays, best first: the adaptive HLS ladder when the API sent one
 * (`hlsUrl`, a bucket key like `videoUrl`), then the MP4. The ladder starts in
 * a second on a slow connection and steps down instead of stalling; the player
 * walks to the MP4 if a ladder will not play. Same rule as the phone app's
 * `getPlaybackUrl`.
 */
export function playbackSources(
  item: { tokenId?: string | number | null; videoUrl?: string | null; hlsUrl?: string | null } | null | undefined,
): string[] {
  if (!item) return [];
  const key = item.hlsUrl?.trim();
  const hls = key && /\.m3u8(?:[?#]|$)/i.test(key) ? cdnPath(key) : '';
  // The first posts used stream routes or extensionless keys for the same MP4.
  const path = item.videoUrl?.trim().replace(/^\/*(?:streams\/video|videos)\/(\d+)$/, 'videos/$1.mp4');
  const mp4 = path ? cdnPath(path) : videoUrl(item.tokenId);
  return [hls, mp4].filter((u, i, all): u is string => !!u && all.indexOf(u) === i);
}

/** Short muted loop used for the hero backdrop. Not every post has one. */
export function previewUrl(tokenId: string | number | null | undefined): string {
  if (tokenId === null || tokenId === undefined) return '';
  const id = String(tokenId).trim();
  return id ? `${CDN_BASE}/previews/${id}.mp4` : '';
}

/**
 * Livepeer HLS for a live stream. This is the only source on the platform that
 * is genuinely adaptive — feed videos are progressive MP4 on the CDN — so a
 * live rail costs a fraction of what a video rail does on a weak connection.
 *
 * Two hosts, in the order web tries them: `.studio` is current and `.com` is
 * the legacy edge that some older streams still resolve on. A player that only
 * knows the first shows a black rectangle for those rather than an error.
 */
const LIVEPEER_HOSTS = ['https://livepeercdn.studio', 'https://livepeercdn.com'] as const;

export function livepeerHls(playbackId: string | null | undefined): string {
  if (!playbackId) return '';
  return `${LIVEPEER_HOSTS[0]}/hls/${playbackId}/index.m3u8`;
}

/** Every candidate playback URL, primary first, for retry-on-error. */
export function livepeerHlsCandidates(playbackId: string | null | undefined): string[] {
  if (!playbackId) return [];
  return LIVEPEER_HOSTS.map((host) => `${host}/hls/${playbackId}/index.m3u8`);
}

/** Livepeer's own frame grab — the only poster a stream has before its first
 *  recording is stored, and the one the live rail leans on. */
export function livepeerThumbnail(playbackId: string | null | undefined): string {
  if (!playbackId) return '';
  return `${LIVEPEER_HOSTS[0]}/hls/${playbackId}/thumbnail.jpg`;
}

/**
 * Riftn's own live server. Streams started since October run here rather than
 * on Livepeer, and a stream says which with `provider: 'mediamtx'`. The phone
 * app's `libs/live-ingest.ts` is the reference and this follows it rule for
 * rule.
 */
const MEDIAMTX_ORIGIN = 'https://live.dehub.io';

export interface LiveSourceRef {
  provider?: string | null;
  playbackId?: string | null;
  playbackUrl?: string | null;
}

export function isSelfHostedLive(stream: LiveSourceRef | null | undefined): boolean {
  return stream?.provider === 'mediamtx';
}

/**
 * Every HLS address a live stream can be watched on, best first.
 *
 * The self-hosted server forwards the broadcaster's Opus audio. Android TV and
 * Fire TV decode it; Apple TV's AVPlayer cannot play Opus inside HLS at all,
 * so tvOS asks for the `-aac` copy the server makes on demand (video
 * untouched), and keeps the original as a fallback. The Samsung build asks for
 * `-aac` too, because not every Samsung set decodes Opus.
 */
export function liveHlsCandidates(stream: LiveSourceRef | null | undefined): string[] {
  const id = stream?.playbackId;
  if (!id) return stream?.playbackUrl ? [stream.playbackUrl] : [];
  if (isSelfHostedLive(stream)) {
    const opus = `${MEDIAMTX_ORIGIN}/${id}/index.m3u8`;
    const aac = `${MEDIAMTX_ORIGIN}/${id}-aac/index.m3u8`;
    return Platform.OS === 'android' ? [opus, aac] : [aac, opus];
  }
  const urls = stream?.playbackUrl ? [stream.playbackUrl] : [];
  return [...new Set([...urls, ...livepeerHlsCandidates(id)])];
}

/**
 * Poster for a stream. The stored thumbnail first; Livepeer's live frame grab
 * only for a Livepeer stream, because the self-hosted server renders none and
 * an image pointed at a 404 is a grey box.
 */
export function liveThumbnail(
  stream: (LiveSourceRef & { thumbnail?: string | null }) | null | undefined,
): string {
  if (stream?.thumbnail) return cdnPath(stream.thumbnail);
  if (isSelfHostedLive(stream)) return '';
  return livepeerThumbnail(stream?.playbackId);
}
