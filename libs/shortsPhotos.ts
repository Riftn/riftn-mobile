import { parseSoundtrack } from './parseSoundtrack';
import { buildFeedImageUrls, getAudioUrl, getAvatarUrl } from './misc';

type PhotoPost = {
  postType?: string; description?: string; imageUrls?: string[]; imageUrl?: string;
  contentRating?: string; is_ppv?: boolean; isLocked?: boolean;
  streamInfo?: { isPayPerView?: boolean; isLockContent?: boolean; lockContentAmount?: number; isAddBounty?: boolean };
  plansDetails?: unknown[];
  audioUrl?: string; videoUrl?: string; media_url?: string;
  minterUser?: { avatarImageUrl?: string } | null; minterAvatarUrl?: string;
};

/** An audio post that can play in the full-screen viewer (ShortsAudioStage). */
export function audioPostUrl(post: PhotoPost): string | undefined {
  if (post.postType !== 'audio' && post.postType !== 'feed-audio') return undefined;
  const file = post.audioUrl || post.videoUrl || post.media_url;
  return file ? getAudioUrl(file) : undefined;
}

export function shortsPhotoMedia(post: PhotoPost, allowSilent = false) {
  const audio = audioPostUrl(post);
  if (audio) {
    const own = buildFeedImageUrls((post.imageUrls?.length ? post.imageUrls : [post.imageUrl]).filter((url): url is string => !!url?.trim?.()))[0];
    const face = getAvatarUrl(post.minterUser?.avatarImageUrl || post.minterAvatarUrl, 400);
    const cover = own || (face && face !== 'default-avatar' ? face : undefined);
    return { audioPost: true, soundtrackUrl: audio, soundtrackTitle: undefined, soundtrackCreator: undefined,
      imageUrls: cover ? [cover] : [], videoUrl: '', hlsUrl: undefined, thumbnail: cover, transcodingStatus: undefined,
      description: (post.description || '').trim(), sound: '' };
  }
  if (post.postType !== 'feed-images') return undefined;
  const parsed = parseSoundtrack(post.description);
  const sound = { soundtrackUrl: parsed?.url, soundtrackTitle: parsed?.title, soundtrackCreator: parsed?.creator };
  // Photo files live under feed-images/{filename}; the API's nfts/images/... path 403s on the CDN.
  const imageUrls = buildFeedImageUrls((post.imageUrls?.length ? post.imageUrls : [post.imageUrl])
    .filter((url): url is string => typeof url === 'string' && !!url.trim() &&
      (/^https?:/i.test(url) || !/^[a-z][a-z\d+.-]*:/i.test(url))));
  if ((!allowSilent && !sound.soundtrackUrl) || !imageUrls.length) return undefined;
  return { ...sound, audioPost: false, imageUrls, videoUrl: '', hlsUrl: undefined, thumbnail: imageUrls[0],
    transcodingStatus: undefined,
    description: (post.description || '').replace(/\[soundtrack:[^\]]*\]/g, '').trim(),
    sound: [sound.soundtrackTitle, sound.soundtrackCreator].filter(Boolean).join(' — ') };
}

/** Shorts has no purchase/reveal gate; only open photo posts enter this viewer. */
export function isShortsPhoto(post: PhotoPost, allowSilent = false): boolean {
  return post.postType === 'feed-images' && !!shortsPhotoMedia(post, allowSilent) && !post.is_ppv && !post.isLocked &&
    !post.streamInfo?.isPayPerView &&
    !(post.streamInfo?.isLockContent && Number(post.streamInfo.lockContentAmount) > 0) &&
    !post.streamInfo?.isAddBounty && !post.plansDetails?.length &&
    (!post.contentRating || post.contentRating === 'safe' || post.contentRating === 'general');
}

export function interleaveShorts<T>(videos: T[], photos: T[]): T[] {
  const result: T[] = [];
  for (let index = 0; index < Math.max(videos.length, photos.length); index++) {
    if (index < videos.length) result.push(videos[index]);
    if (index < photos.length) result.push(photos[index]);
  }
  return result;
}
