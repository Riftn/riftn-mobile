import { isShortsPhoto, shortsPhotoMedia, interleaveShorts } from '../../libs/shortsPhotos';
import { isReelSlide, reelStillOf } from '../../libs/profileReel';
const post = { postType: 'feed-images', imageUrls: ['one.jpg', 'two.jpg'], description: 'Caption [soundtrack:5373:Song:Artist]' };
it('keeps the whole slideshow with one soundtrack and no guessed video', () => {
  expect(shortsPhotoMedia(post)).toMatchObject({ videoUrl: '', description: 'Caption',
    soundtrackUrl: 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com/feed-audio/5373-audio.mp3' });
  expect(shortsPhotoMedia(post)?.imageUrls).toHaveLength(2);
  expect(shortsPhotoMedia({ ...post, imageUrls: ['nfts/images/5421-1.jpg'] })?.imageUrls[0]).toContain('/feed-images/5421-1.jpg');
  expect(isShortsPhoto(post)).toBe(true);
});
it('excludes gated, mature, silent or invalid photos', () => {
  for (const change of [{ description: '' }, { contentRating: 'mature' }, { imageUrls: ['javascript:bad'] },
    { plansDetails: [{}] }, { streamInfo: { isPayPerView: true } },
    { streamInfo: { isLockContent: true, lockContentAmount: 1 } }, { streamInfo: { isAddBounty: true } }]) {
    expect(isShortsPhoto({ ...post, ...change })).toBe(false);
  }
});
it('interleaves without losing the longer source', () => {
  expect(interleaveShorts(['v1'], ['p1', 'p2'])).toEqual(['v1', 'p1', 'p2']);
});
it('opens a silent photo directly without inventing a video or soundtrack', () => {
  const silent = { ...post, description: 'A photo' };
  expect(isShortsPhoto(silent, true)).toBe(true);
  expect(isShortsPhoto({ ...silent, streamInfo: { isPayPerView: true } }, true)).toBe(false);
  const media = shortsPhotoMedia(silent, true);
  expect(media?.imageUrls).toHaveLength(2);
  expect(media?.videoUrl).toBe('');
  expect(media?.soundtrackUrl).toBeUndefined();
});
it('plays an audio post as its own slide, never as part of the photo mix', () => {
  const song = { postType: 'feed-audio', audioUrl: 'feed-audio/7-audio.mp3', description: 'New single', minterAvatarUrl: 'avatars/a.jpg' };
  const media = shortsPhotoMedia(song, true);
  expect(media).toMatchObject({ audioPost: true, videoUrl: '', description: 'New single' });
  expect(media?.soundtrackUrl).toMatch(/feed-audio\/7-audio\.mp3$/);
  expect(media?.imageUrls).toHaveLength(1);
  expect(isShortsPhoto(song, true)).toBe(false);
  expect(reelStillOf(song as any)).toBeNull();
  expect(isReelSlide(song as any)).toBe(true);
  expect(reelStillOf({ ...song, isLocked: true } as any)?.kind).toBe('locked');
});
