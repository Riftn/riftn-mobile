/**
 * Prepare a linked post for the Moment editor. Photos and stream covers can
 * be edited as pictures. Video Moments are cut from the original by the server.
 */
import * as FileSystem from "expo-file-system/legacy";
import { Image } from "react-native";
import { getNFT } from "../../services/nft.service";
import { buildCdnPath, buildFeedImageUrls, DEFAULT_BANNER_SENTINEL, resolveThumbnail, storedAvatarSources } from "../../libs/misc";
import { hintedImageRatio } from "../../libs/image-size-hints";
import { hasStreamEnded, isStreamLive } from "../../libs/live-status";
import { WEBSITE_LINK } from "../../config/links";
import { resolveViewCount } from "../../libs/numbers.util";
import { resolveLikeCount } from "../../libs/reactions";
import { isGatedPost } from "../../libs/content-gate";
import { stripSoundtrackTag } from "../../libs/parseSoundtrack";

export { isGatedPost };

export interface PostMomentMedia {
  kind: "photo" | "video";
  uri: string;
  mimeType: string;
  width: number;
  height: number;
  duration: number;
  postTokenId: number;
  details: PostMomentDetails;
}

export type PostMomentKind = "photo" | "video" | "text" | "live";

export interface PostMomentDetails {
  authorName?: string;
  /** The @handle, when the post has one. */
  authorHandle?: string;
  authorAddress?: string;
  avatarUrl?: string;
  title?: string;
  description?: string;
  kind?: PostMomentKind;
  videoPost?: Record<string, any>;
  /** The creator's account is private: open their profile, not the post. */
  authorPrivate?: boolean;
  views?: number;
  likes?: number;
}

/** Background picture a text post's Moment is drawn on; the card shows the words. */
const TEXT_MOMENT_BACKDROP = `${WEBSITE_LINK}/moment-text.jpg`;
const TEXT_TYPES = new Set(["feed-simple", "article"]);

export function postMomentKind(postType: unknown): PostMomentKind | undefined {
  const type = String(postType || "");
  if (type === "live") return "live";
  if (VIDEO_TYPES.has(type)) return "video";
  if (PHOTO_TYPES.has(type)) return "photo";
  if (TEXT_TYPES.has(type)) return "text";
  return undefined;
}

const songless = (words: unknown) => (typeof words === "string" ? stripSoundtrackTag(words) : undefined);

function firstText(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === "string" && !!value.trim())?.trim();
}

function postDetails(post: Record<string, any>): PostMomentDetails {
  const user = post.minterUser;
  const { uri } = storedAvatarSources(firstText(user?.avatarImageUrl, post.minterAvatarUrl), firstText(post.minter, user?.address), 28);
  const stream = post.postType === "live" ? post.stream : undefined;
  // A post with a song carries it as a tag in its words, which nobody should read.
  const title = firstText(stream?.title, songless(post.title), songless(post.name));
  const description = firstText(stream?.description, songless(post.description));
  return {
    authorName: firstText(user?.displayName, post.minterDisplayName, post.minterUsername, user?.username, post.mintername),
    authorHandle: firstText(user?.username, post.minterUsername, post.mintername),
    authorAddress: firstText(post.minter, user?.address)?.toLowerCase(),
    avatarUrl: uri ?? undefined,
    title,
    description: description === title ? undefined : description,
    kind: postMomentKind(post.postType),
    authorPrivate: user?.isPrivate === true || post.minterIsPrivate === true,
    views: resolveViewCount(post),
    likes: resolveLikeCount(post),
  };
}

export async function getPostMomentDetails(tokenId: number, signedIn: boolean): Promise<PostMomentDetails | null> {
  const { result: post } = await getNFT(tokenId, { allowAnonymous: !signedIn });
  if (!canShareToMoment(post) || post.isHidden || post.isDeleted || post.justMe || post.mediaPrivate) return null;
  const details = postDetails(post);
  if (details.kind === "video" && !details.authorPrivate) details.videoPost = post;
  return details;
}

export class PostMomentError extends Error {
  constructor(public reason: "gated" | "kind" | "load") {
    super(reason);
  }
}

const PHOTO_TYPES = new Set(["feed-images", "image"]);
const VIDEO_TYPES = new Set(["video", "short"]);

/** Whether a public post's menu should offer "Share to Moment". */
export function canShareToMoment(post: any): boolean {
  if (!post || isGatedPost(post) || post.isPPV || post.isLocked) return false;
  const type = String(post.postType || "");
  if (type === "live") {
    const stream = post.stream;
    return !post.isHidden && !post.justMe && !post.mediaPrivate && !isGatedPost(stream)
      && (isStreamLive(stream) || hasStreamEnded(stream));
  }
  return VIDEO_TYPES.has(type) || TEXT_TYPES.has(type) || (PHOTO_TYPES.has(type) && (post.imageUrls?.length > 0 || !!post.imageUrl));
}

const mediaUrl = (path: string) => (/^https?:\/\//i.test(path) ? path : buildCdnPath(
  path.replace(/^\/+/, "").replace(/^streams\/video\/(\d+)$/, "videos/$1").replace(/^(videos\/\d+)$/, "$1.mp4"),
));

/** What a post that is already on screen shows of itself while its own file is fetched. */
export function peekPostMoment(post: Record<string, any>, imageIndex = 0, pictureWidth?: number): { details: PostMomentDetails; picture?: string; ratio?: number } {
  const details = postDetails(post);
  if (details.kind === "text") return { details };
  if (details.kind === "photo") {
    const urls: string[] = Array.isArray(post.imageUrls) ? post.imageUrls : [];
    const url = urls[imageIndex] ?? urls[0] ?? post.imageUrl;
    return { details, picture: buildFeedImageUrls(url ? [String(url)] : [], pictureWidth)[0], ratio: hintedImageRatio(url) };
  }
  const { w, h } = post.videoInfo ?? {};
  const cover = resolveThumbnail(details.kind === "live" ? { thumbnail: post.stream?.thumbnail || post.imageUrl } : post, pictureWidth);
  return {
    details,
    picture: cover === DEFAULT_BANNER_SENTINEL ? undefined : cover,
    ratio: w > 0 && h > 0 ? w / h : undefined,
  };
}

/** `imageIndex`: the picture a multi-photo post was swiped to when it was shared. */
export async function loadPostMoment(tokenId: number, imageIndex = 0): Promise<PostMomentMedia> {
  const post: any = await getNFT(tokenId).then((r) => r.result).catch(() => null);
  if (!post) throw new PostMomentError("load");
  if (isGatedPost(post)) throw new PostMomentError("gated");
  const details = postDetails(post);
  const type = String(post.postType || "");
  if (type === "live") {
    if (!isStreamLive(post.stream) && !hasStreamEnded(post.stream)) throw new PostMomentError("load");
    if (!canShareToMoment(post)) throw new PostMomentError("gated");
    const cover = post.stream?.thumbnail || post.imageUrl;
    for (const src of [cover && mediaUrl(cover), `${WEBSITE_LINK}/og/live-studio.jpg`]) {
      if (!src) continue;
      const image = await downloadMomentPhoto(src, tokenId);
      if (image?.size) return { ...image.media, ...image.size, details };
    }
    throw new PostMomentError("load");
  }
  const w = Number(post.videoInfo?.w) || 1080;
  const h = Number(post.videoInfo?.h) || 1920;
  if (VIDEO_TYPES.has(type) && post.videoUrl) {
    const uri = mediaUrl(String(post.videoUrl));
    if (!uri) throw new PostMomentError("load");
    const duration = Number(post.videoDuration);
    return { kind: "video", uri, mimeType: "video/mp4", width: w, height: h, duration: Number.isFinite(duration) && duration > 0 ? duration : 0, postTokenId: tokenId, details };
  }
  // Text posts: the Moment is a plain background; the card draws the words.
  if (TEXT_TYPES.has(type)) {
    const result = await downloadMomentPhoto(TEXT_MOMENT_BACKDROP, tokenId);
    if (!result) throw new PostMomentError("load");
    return { ...result.media, ...(result.size ?? { width: 1080, height: 1920 }), details };
  }
  // Photo posts' files live under feed-images/{filename}; the API's nfts/images/... path 403s.
  const urls: unknown[] = Array.isArray(post.imageUrls) ? post.imageUrls : [];
  const at = Math.max(0, Math.min(Math.floor(imageIndex) || 0, urls.length - 1));
  const listed = typeof urls[at] === "string" ? String(urls[at]) : typeof urls[0] === "string" ? String(urls[0]) : "";
  const image = listed
    ? (/^https?:\/\//i.test(listed) ? listed : `feed-images/${listed.split("/").pop()}`)
    : PHOTO_TYPES.has(type) && post.imageUrl ? String(post.imageUrl) : "";
  if (PHOTO_TYPES.has(type) && image) {
    const src = mediaUrl(image);
    if (!src) throw new PostMomentError("load");
    const result = await downloadMomentPhoto(src, tokenId);
    if (!result) throw new PostMomentError("load");
    return { ...result.media, ...(result.size ?? { width: 1080, height: 1350 }), details };
  }
  throw new PostMomentError("kind");
}

async function downloadMomentPhoto(src: string, tokenId: number) {
  const ext = (/\.(png|webp|jpe?g|gif)(\?|$)/i.exec(src)?.[1] || "jpg").toLowerCase();
  const local = `${FileSystem.cacheDirectory}moment-post-${tokenId}-${Date.now()}.${ext}`;
  const dl = await FileSystem.downloadAsync(src, local).catch(() => null);
  if (!dl || dl.status >= 400) return null;
  const size = await new Promise<{ width: number; height: number } | null>((resolve) => {
    Image.getSize(dl.uri, (width, height) => resolve({ width, height }), () => resolve(null));
  });
  const mimeType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return { media: { kind: "photo" as const, uri: dl.uri, mimeType, duration: 0, postTokenId: tokenId }, size };
}
