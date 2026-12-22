import { canOpenPostVideoViewer, canRevealMatureStill, canRevealMatureVideo, postVideoViewerParams } from '../../navigation/postVideoViewerParams';

it.each([
  { postType: 'video' }, { postType: 'short' }, {},
  // The viewer keeps the warning on the clip itself.
  { postType: 'video', spoilerText: 'Reveal first' },
])('opens an ordinary ready video directly: %j', post => {
  expect(canOpenPostVideoViewer(post)).toBe(true);
});

it.each([
  { postType: 'live' }, { streamInfo: { isLive: true } }, { streamKey: 'live' },
  { postType: 'feed-audio' }, { postType: 'feed-images' }, { postType: 'feed-simple' },
  { streamInfo: { isPayPerView: true } },
  { streamInfo: { isLockContent: true, lockContentAmount: 1 } },
  { stream: { streamInfo: { isPayPerView: true } } },
  { plansDetails: [{}] }, { visibility: 'followers' }, { visibility: 'direct' },
  { contentRating: 'mature' },
  { isBlocked: true }, { blockedYou: true },
  { transcodingStatus: 'pending' }, { transcodingStatus: 'on' }, { transcodingStatus: 'failed' },
])('retains the existing gate/detail path: %j', post => {
  expect(canOpenPostVideoViewer(post)).toBe(false);
});

it('respects the live card gate result even when the cached post looks public', () => {
  expect(canOpenPostVideoViewer({ postType: 'video' }, true)).toBe(false);
});

it('hands the already-loaded post and poster to the viewer with video continuation', () => {
  const item = { tokenId: 42, postType: 'video', hlsUrl: 'https://media.example/42.m3u8' };
  const params = postVideoViewerParams(item, item.tokenId, 'https://media.example/42.jpg');
  expect(params.initialItems[0]).toBe(item);
  expect(params.initialIndex).toBe(0);
  expect(params.initialThumbnail).toBe('https://media.example/42.jpg');
  expect(params.feedParams).toEqual({ brainrot: true, fromId: '42' });
});

it('accepts a zero token ID and a post without a poster', () => {
  const item = { tokenId: 0 };
  const params = postVideoViewerParams(item, 0);
  expect(params.initialItems[0]).toBe(item);
  expect(params.feedParams.fromId).toBe('0');
  expect(params.initialThumbnail).toBeUndefined();
});

it('continues through the profile tab the video was opened from', () => {
  const item = { tokenId: 7, postType: 'video' };
  const profileFeed = { minter: '0xabc', postType: 'video' as const };
  const params = postVideoViewerParams(item, item.tokenId, undefined, profileFeed);
  expect(params.feedParams).toEqual({ profileFeed, fromId: '7' });
});

it('requires a separate reveal for an otherwise playable mature video', () => {
  const post = { postType: 'video', contentRating: 'mature' };
  expect(canOpenPostVideoViewer(post)).toBe(false);
  expect(canRevealMatureVideo(post)).toBe(true);
});

it.each([
  { postType: 'feed-images' }, { postType: 'live' }, { isBlocked: true }, { blockedYou: true },
  { isHidden: true }, { isLocked: true }, { is_ppv: true }, { plansDetails: [{}] },
  { streamInfo: { isPayPerView: true } }, { streamInfo: { isAddBounty: true } },
  { streamInfo: { isLockContent: true, lockContentAmount: 1 } },
  { visibility: 'followers' }, { visibility: 'direct' }, { transcodingStatus: 'pending' },
  { transcodingStatus: 'failed' },
])('keeps restricted mature posts out of inline playback: %j', flags => {
  expect(canRevealMatureVideo({ postType: 'video', contentRating: 'mature', ...flags })).toBe(false);
});

it('opens mature photos and words in place, and never paid, private or blocked ones', () => {
  for (const postType of ['feed-images', 'feed-simple']) {
    const post = { postType, contentRating: 'mature' };
    expect(canRevealMatureStill(post)).toBe(true);
    for (const flags of [{ isLocked: true }, { is_ppv: true }, { visibility: 'followers' }, { blockedYou: true }, { isHidden: true }, { streamInfo: { isPayPerView: true } }]) {
      expect(canRevealMatureStill({ ...post, ...flags })).toBe(false);
    }
  }
});
