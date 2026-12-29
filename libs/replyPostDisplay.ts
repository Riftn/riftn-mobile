import { buildImageUrl, getImageUrl, getImageUrlApiSimple } from "./misc";
import { getNFT } from "../services/nft.service";
import env from "../config/env";
import type { UserReplyItem, UserReplyPost } from "../services/user.service";

const UNTITLED = "untitled";
const VISUAL_POST_TYPES = new Set(["feed-images", "image", "video", "short"]);

function cleanText(value?: string | null): string {
  return (value || "").replace(/\s+/g, " ").trim();
}

function isVisualPostType(postType?: string): boolean {
  return !!postType && VISUAL_POST_TYPES.has(postType);
}

function isApiImagePath(path: string): boolean {
  return (
    path.includes("feed-images") ||
    path.includes("nfts/images") ||
    path.startsWith("nfts/")
  );
}

export function resolveReplyPostTitle(post?: UserReplyPost | null): string | undefined {
  if (!post) return undefined;
  const title = cleanText(post.title || post.name);
  if (title && title.toLowerCase() !== UNTITLED) return title;
  const description = cleanText(post.description);
  if (description) {
    return description.length > 120 ? `${description.slice(0, 120)}…` : description;
  }
  return undefined;
}

/** Mirrors QuotedPostEmbed / FeedCard URL rules per post type. */
export function resolveReplyPostThumbnail(
  post: UserReplyPost | null | undefined,
  tokenId: number,
): string | undefined {
  if (!post) return undefined;
  const postType = post.postType ?? "feed-simple";

  if (postType === "feed-images" || postType === "image") {
    const urls = Array.isArray(post.imageUrls) ? post.imageUrls : [];
    if (urls.length > 0) {
      const url = getImageUrlApiSimple(urls[0]);
      return url || undefined;
    }
    const fallback = post.imageUrl || post.thumbnailUrl || post.thumbnail_url;
    if (fallback) {
      if (fallback.startsWith("http://") || fallback.startsWith("https://")) return fallback;
      if (isApiImagePath(fallback)) return getImageUrlApiSimple(fallback) || undefined;
      return getImageUrl(fallback) || buildImageUrl(post.tokenId ?? tokenId, fallback) || undefined;
    }
    return undefined;
  }

  // A live post's picture is the stream's own poster, a CDN key such as
  // "live/thumbnails/<id>.jpg". Built as a post image path it never loads and
  // the reply showed an empty box.
  if (postType === "live") {
    const raw = post.thumbnailUrl || post.thumbnail_url || post.imageUrl;
    if (!raw) return undefined;
    return raw.startsWith("http://") || raw.startsWith("https://") ? raw : `${env.CDN_BASE_URL}/${raw.replace(/^\/+/, "")}`;
  }

  if (postType === "video" || postType === "short") {
    const raw =
      post.thumbnailUrl ||
      post.thumbnail_url ||
      post.imageUrl ||
      (post.videoUrl ? post.imageUrl : undefined);
    if (!raw) return undefined;
    if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
    if (isApiImagePath(raw)) return getImageUrlApiSimple(raw) || undefined;
    return getImageUrl(raw) || buildImageUrl(post.tokenId ?? tokenId, raw) || undefined;
  }

  const firstFeedImage = Array.isArray(post.imageUrls) ? post.imageUrls[0] : undefined;
  const rawThumb =
    post.thumbnailUrl ||
    post.thumbnail_url ||
    firstFeedImage ||
    post.imageUrl;
  if (!rawThumb) return undefined;
  if (rawThumb.startsWith("http://") || rawThumb.startsWith("https://")) return rawThumb;
  if (isApiImagePath(rawThumb)) return getImageUrlApiSimple(rawThumb) || undefined;
  return buildImageUrl(post.tokenId ?? tokenId, rawThumb) || getImageUrl(rawThumb) || undefined;
}

/**
 * Title and body the way the feed card splits them: the API often copies the
 * first line of the body into `name`, so a name is a title only when it says
 * something the body does not.
 */
export function resolveReplyPostBody(post?: UserReplyPost | null): { title?: string; body?: string } {
  if (!post) return {};
  const name = cleanText(post.title || post.name);
  const description = (post.description || "").trim();
  const hasTitle =
    name.length > 0 &&
    name.toLowerCase() !== UNTITLED &&
    name !== description.replace(/\s+/g, " ").trim() &&
    !description.replace(/\s+/g, " ").trim().startsWith(name);
  const body = description || (hasTitle ? "" : name);
  return { title: hasTitle ? name : undefined, body: body || undefined };
}

/** The comments endpoint never names the post's author; the full post does. */
export function needsReplyPostAuthor(post?: UserReplyPost | null): boolean {
  if (post?.full) return false;
  return !post || (!post.minterUser && !post.minterUsername && !post.minterDisplayName);
}

/**
 * Bound concurrent lookups even when many rows mount in a single fling.
 * The server previously rate limited a burst of 20 requests in a second.
 */
const LOOKUPS_AT_ONCE = 3;
let lookupsRunning = 0;
const lookupQueue: Array<() => void> = [];

function fewAtATime<T>(run: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      lookupsRunning++;
      run().then(resolve, reject).finally(() => {
        lookupsRunning--;
        lookupQueue.shift()?.();
      });
    };
    if (lookupsRunning < LOOKUPS_AT_ONCE) start();
    else lookupQueue.push(start);
  });
}

const replyPostRequests = new Map<number, Promise<UserReplyPost | null>>();

// The profile starts with four rows per render batch. Warm two batches.
// Later replies fetch in UserReplyCard as they enter the render window.
// Queuing the entire history here starves newly visible rows.
export function warmInitialReplyPosts(replies: readonly Pick<UserReplyItem, "tokenId" | "post">[]) {
  for (const reply of replies.slice(0, 8)) {
    const tokenId = reply.tokenId ?? reply.post?.tokenId ?? 0;
    if (tokenId && (needsReplyPostAuthor(reply.post) || needsReplyPostEnrichment(reply.post, tokenId))) {
      void loadReplyPost(tokenId);
    }
  }
}

/** Posts already fetched, readable without waiting. */
const replyPostsLoaded = new Map<number, UserReplyPost>();

/**
 * The post behind a reply if it has already been fetched. A card that scrolls
 * back into view starts with it, instead of a skeleton that then grows to the
 * full card and shoves the list.
 */
export function peekReplyPost(tokenId: number): UserReplyPost | undefined {
  return replyPostsLoaded.get(tokenId);
}

/**
 * Fetch the full post behind a reply once per tokenId — every reply on the
 * same post shares the request. Resolves null when the post cannot be read
 * (deleted, hidden, network), and forgets the failure so a remount can retry.
 */
export function loadReplyPost(tokenId: number): Promise<UserReplyPost | null> {
  let pending = replyPostRequests.get(tokenId);
  if (!pending) {
    pending = fewAtATime(() => getNFT(tokenId))
      .then((res) => {
        const nft = res?.result;
        if (!nft) throw new Error("no post");
        const post = nftToReplyPost(nft as Record<string, any>, tokenId);
        replyPostsLoaded.set(tokenId, post);
        return post;
      })
      .catch(() => {
        replyPostRequests.delete(tokenId);
        return null;
      });
    replyPostRequests.set(tokenId, pending);
  }
  return pending;
}

export function hasDisplayablePostContext(
  post?: UserReplyPost | null,
  tokenId?: number,
): boolean {
  if (!post && !tokenId) return false;
  const tid = post?.tokenId ?? tokenId ?? 0;
  return !!resolveReplyPostTitle(post) || !!resolveReplyPostThumbnail(post, tid);
}

/** Fetch full NFT when comments API only returns sparse post context. */
export function needsReplyPostEnrichment(
  post: UserReplyPost | undefined,
  tokenId: number,
): boolean {
  if (!tokenId) return false;
  if (!post) return true;
  if (post.full) return false;
  if (resolveReplyPostThumbnail(post, tokenId)) return false;
  if (isVisualPostType(post.postType)) return true;
  return !hasDisplayablePostContext(post, tokenId);
}

export function nftToReplyPost(nft: Record<string, any>, tokenId: number): UserReplyPost {
  return {
    tokenId,
    name: nft.name,
    title: nft.title,
    description: nft.description,
    articleBody: nft.articleBody,
    imageUrl: nft.imageUrl,
    imageUrls: nft.imageUrls,
    thumbnailUrl: nft.thumbnailUrl ?? nft.thumbnail_url,
    thumbnail_url: nft.thumbnail_url ?? nft.thumbnailUrl,
    videoUrl: nft.videoUrl,
    hlsUrl: nft.hlsUrl,
    postType: nft.postType ?? nft.media_type,
    createdAt: nft.createdAt,
    minter: nft.minter,
    minterUsername: nft.minterUsername ?? nft.minterUser?.username ?? nft.mintername,
    minterDisplayName: nft.minterDisplayName ?? nft.minterUser?.displayName,
    minterAvatarUrl: nft.minterAvatarUrl ?? nft.minterUser?.avatarImageUrl,
    minterUser: nft.minterUser ?? undefined,
  };
}
