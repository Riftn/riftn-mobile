/**
 * Profile reel
 * ============
 * A tap on a post in a profile's grid opens that creator's posts one by one in
 * the Shorts viewer, from the tapped one: videos play, photos page sideways,
 * and everything else is a "still" slide (a text poster, a comic deck, an
 * article cover, or a lock for a paid post) drawn by ReelStillSlide.
 */
import { audioPostUrl } from "./shortsPhotos";
import { isHoldGated, isSubscriberGated } from "./content-gate";
import { isStreamLive } from "./live-status";
import { buildFeedImageUrls } from "./misc";

export interface ReelStill {
  kind: "text" | "comic" | "article" | "locked";
  text?: string;
  title?: string;
  images?: string[];
  captions?: string[];
  alts?: string[];
  border?: string;
  cover?: string;
  /** A text post's own backdrop (Token.postBg), over the profile's. */
  postBg?: string;
  /** The post's token, for its poll. */
  tokenId?: number;
  /** A quote post's quoted post (the API's inline row), drawn above the words as a reply chain. */
  quoted?: Row;
  /** Who wrote the quote, for the chain's second line. */
  authorName?: string;
  authorAvatar?: string;
  /** Links in the words whose preview card the poster closed. */
  hiddenLinks?: string[];
}

type Row = Record<string, any>;

/**
 * A video post. The first videos (2024) were minted before posts had a
 * postType, so theirs is empty: a video file on the row is what marks them.
 */
export function isReelVideo(row: Row): boolean {
  const type = row.postType;
  if (type === "video" || type === "short") return true;
  return !type && !!(row.videoUrl || row.videoExt);
}

function listOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string" && !!v.trim());
  return typeof value === "string" && value.trim() ? [value] : [];
}

function imagesOf(row: Row): string[] {
  const raw = listOf(row.imageUrls).length ? listOf(row.imageUrls) : listOf(row.imageUrl);
  return buildFeedImageUrls(raw.filter((url) => /^https?:/i.test(url) || !/^[a-z][a-z\d+.-]*:/i.test(url))) || [];
}

/** Paid, held or subscriber-only, and not yet opened by this viewer. */
function isLockedFor(row: Row): boolean {
  if (row.isOwner || row.isUnlocked) return false;
  const info = row.streamInfo || {};
  if (row.is_ppv || info.isPayPerView) return true;
  if (isHoldGated(info.isLockContent, info.lockAmount ?? info.lockContentAmount)) return true;
  if (row.isLocked) return true;
  return isSubscriberGated(row.plansDetails, false);
}

/** Blocked, deleted, or hidden by its author: it stays out of view. */
export function isWithheldPost(row: Row): boolean {
  return !!(row.isBlocked || row.blockedYou || row.isDeleted || row.isRemoved || (row.isHidden && !row.isOwner));
}

/** What a text slide carries besides its words: token, quoted post, author, closed link cards. */
function textExtras(row: Row): Partial<ReelStill> {
  const id = Number(row.tokenId ?? row.id);
  const quoted = !row.quoteRevoked && row.quotedPost && typeof row.quotedPost === "object" ? row.quotedPost : undefined;
  return {
    tokenId: Number.isFinite(id) && id > 0 ? id : undefined,
    quoted,
    authorName: row.minterUser?.displayName || row.minterDisplayName || row.minterUser?.username || row.minterUsername || undefined,
    authorAvatar: row.minterUser?.avatarImageUrl || row.minterAvatarUrl || undefined,
    hiddenLinks: listOf(row.hiddenLinkPreviews).length ? listOf(row.hiddenLinkPreviews) : undefined,
  };
}

/**
 * The still slide for a row, or null when the viewer plays it as it always
 * has (a video, or a photo post with the photo pager).
 */
export function reelStillOf(row: Row | null | undefined): ReelStill | null {
  if (!row) return null;
  const type = row.postType;
  if (isReelVideo(row)) {
    return isLockedFor(row) ? { kind: "locked", cover: row.thumbnail || row.imageUrl || undefined } : null;
  }
  if (type === "live") return null;
  if (isLockedFor(row)) return { kind: "locked", cover: undefined };
  if (audioPostUrl(row)) return null; // plays like a video (ShortsAudioStage)
  const text = String(row.description || "").replace(/\[soundtrack:[^\]]*\]/g, "").trim();
  const title = String(row.name || row.title || "").trim();
  if (row.articleBody) {
    return {
      kind: "article",
      title: title || text.split("\n")[0],
      text: String(row.articleBody).slice(0, 600),
      cover: row.articleImageUrl ? buildFeedImageUrls([row.articleImageUrl])[0] : undefined,
    };
  }
  if (type === "feed-images") {
    const images = imagesOf(row);
    if (!images.length) return text || title ? { kind: "text", text: text || title, ...textExtras(row) } : null;
    if (row.layout === "comic") {
      return { kind: "comic", images, captions: listOf(row.mediaCaptions), alts: listOf(row.mediaDescriptions), border: row.comicBorder || undefined };
    }
    return null; // the photo pager
  }
  const words = text || title;
  const extras = textExtras(row);
  return words || extras.quoted ? { kind: "text", text: words, postBg: typeof row.postBg === "string" && row.postBg ? row.postBg : undefined, ...extras } : null;
}

/**
 * A past live: a live post whose stream is no longer on air. It opens in the
 * live player as a replay, full screen, not on the post page.
 */
export function isReplayRow(row: Row): boolean {
  if (row.postType !== "live") return false;
  return !isStreamLive(row.stream, String(row.status ?? "").toUpperCase() === "LIVE");
}

/** Whether a row can be a slide in the reel at all. */
export function isReelSlide(row: Row): boolean {
  // Photos and videos first: a stray stream key on one must not push it out
  // of the reel onto the old post page.
  if (row.postType === "feed-images" || isReelVideo(row)) return true;
  if (row.postType === "live" || row.streamKey) return false;
  if (audioPostUrl(row)) return true;
  if (isReelVideo(row) || row.postType === "feed-images") return true;
  return !!reelStillOf(row);
}
