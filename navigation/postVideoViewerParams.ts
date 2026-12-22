import { isHoldGated } from '../libs/content-gate';
import type { ProfileFeedOrigin } from '../libs/profileFeedOrigin';

/**
 * Keep every video entry on the same seeded viewer/continuation contract.
 * Opened from a profile tab, the viewer plays on through that tab's videos
 * instead of the ranked mix.
 */
export function postVideoViewerParams<T>(item: T, tokenId: string | number, initialThumbnail?: string, profileFeed?: ProfileFeedOrigin | null) {
  return {
    initialIndex: 0,
    initialItems: [item],
    initialThumbnail,
    feedParams: profileFeed
      ? { profileFeed, fromId: String(tokenId) }
      : { brainrot: true, fromId: String(tokenId) },
  };
}

type ViewerPost = {
  postType?: string; videoDuration?: number; streamKey?: string;
  visibility?: string | null; contentRating?: string; spoilerText?: string | null;
  transcodingStatus?: string; plansDetails?: unknown[] | null;
  isBlocked?: boolean; blockedYou?: boolean;
  streamInfo?: any; stream?: { streamInfo?: any };
  isLocked?: boolean; is_ppv?: boolean; is_w2e?: boolean; plans?: unknown[];
  isHidden?: boolean; isDeleted?: boolean; isRemoved?: boolean;
};

export function canOpenPostVideoViewer(post: ViewerPost, gated = false): boolean {
  return !gated && post.contentRating !== 'mature' && isReadyVideo(post);
}

/** Only an explicit reveal inside Shorts can play a mature clip. */
export function canRevealMatureVideo(post: ViewerPost): boolean {
  return isReadyVideo(post) && isOpenMature(post);
}

/** The same for a photo, text or article post: it opens on its own slide. */
export function canRevealMatureStill(post: ViewerPost): boolean {
  return isPublicPost(post) && isOpenMature(post);
}

function isOpenMature(post: ViewerPost): boolean {
  const info = post.streamInfo ?? post.stream?.streamInfo;
  return post.contentRating === 'mature'
    && !post.isHidden && !post.isDeleted && !post.isRemoved
    && !post.isLocked && !post.is_ppv && !post.is_w2e && !post.plans?.length && !info?.isAddBounty;
}

function isReadyVideo(post: ViewerPost): boolean {
  if (post.postType && post.postType !== 'video' && post.postType !== 'short') return false;
  // A content warning no longer sends the video to the post page: the shorts
  // viewer shows the warning on the clip itself (WarningShortSlide).
  return isPublicPost(post) && !['pending', 'on', 'failed'].includes(post.transcodingStatus ?? '');
}

/** Not on air, blocked, private, paid or held. */
function isPublicPost(post: ViewerPost): boolean {
  const info = post.streamInfo ?? post.stream?.streamInfo ?? {};
  if (post.postType === 'live' || info.isLive || post.streamKey) return false;
  if (post.isBlocked || post.blockedYou) return false;
  if (post.visibility && post.visibility !== 'public') return false;
  return !(post.plansDetails?.length || info.isPayPerView || isHoldGated(info.isLockContent, info.lockAmount ?? info.lockContentAmount));
}
