import { isWithheldPost, reelStillOf } from '../../libs/profileReel';

const video = { tokenId: 42, postType: 'short', contentRating: 'mature' };
const ppv = { isPayPerView: true, payPerViewAmount: 5 };

it.each([
  { streamInfo: ppv }, { is_ppv: true }, { isLocked: true },
  { streamInfo: { isLockContent: true, lockContentAmount: 10 } },
  { postType: 'feed-images', imageUrls: ['a.jpg'], streamInfo: ppv },
  { postType: 'feed-simple', description: 'Secret', streamInfo: ppv },
])('shows the lock in the feed, without the words, until it is unlocked: %j', flags => {
  const still = reelStillOf({ ...video, ...flags });
  expect(still?.kind).toBe('locked');
  expect(still?.text).toBeUndefined();
  expect(reelStillOf({ ...video, ...flags, isUnlocked: true })?.kind).not.toBe('locked');
  expect(reelStillOf({ ...video, ...flags, isOwner: true })?.kind).not.toBe('locked');
});

it.each([
  {}, { visibility: 'followers' }, { transcodingStatus: 'pending' }, { streamInfo: { isAddBounty: true } },
  { plansDetails: [{ alreadySubscribed: true }] },
])('plays an open video in the feed: %j', flags => {
  expect(reelStillOf({ ...video, ...flags })).toBeNull();
});

it('keeps blocked, deleted and hidden posts out of view', () => {
  for (const flags of [{ isBlocked: true }, { blockedYou: true }, { isDeleted: true }, { isRemoved: true }, { isHidden: true }]) {
    expect(isWithheldPost({ ...video, ...flags })).toBe(true);
  }
  expect(isWithheldPost({ ...video, isHidden: true, isOwner: true })).toBe(false);
  expect(isWithheldPost(video)).toBe(false);
});
