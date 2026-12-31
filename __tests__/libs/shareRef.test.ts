jest.mock('../../libs/analytics', () => ({ track: jest.fn() }));
// Runs as the Android and web build; the App Store build never tags shares.
let mockAppStoreBuild = false;
jest.mock('../../config/storefront', () => ({
  get IS_APP_STORE_BUILD() { return mockAppStoreBuild; },
}));
import { Share } from 'react-native';
import { track } from '../../libs/analytics';
import {
  getShareRefCode,
  setShareRefCode,
  shareContentWithRef,
  shareWithRef,
  withLiveShareRef,
  withShareRef,
  withShareRefText,
} from '../../libs/shareRef';

// The jest preset leaves these constants undefined, which would make every result look shared.
Object.assign(Share, { sharedAction: 'sharedAction', dismissedAction: 'dismissedAction' });
const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: 'com.apple.UIKit.activity.Message' });
beforeEach(() => { jest.clearAllMocks(); setShareRefCode('ABC123'); });

describe('withShareRef', () => {
  it('adds the code to dehub.io links, keeping existing query and hash', () => {
    expect(withShareRef('https://dehub.io/app/post/12')).toBe('https://dehub.io/app/post/12?ref=ABC123');
    expect(withShareRef('https://dehub.io/app/post/12?c=9')).toBe('https://dehub.io/app/post/12?c=9&ref=ABC123');
    expect(withShareRef('https://www.dehub.io/@mal#top')).toBe('https://www.dehub.io/@mal?ref=ABC123#top');
    expect(withShareRef('https://dehub.io')).toBe('https://dehub.io?ref=ABC123');
  });

  it('leaves other hosts, invite links and already tagged links alone', () => {
    expect(withShareRef('https://evil.com/?x=https://dehub.io')).toBe('https://evil.com/?x=https://dehub.io');
    expect(withShareRef('https://dehub.io.evil.com/app')).toBe('https://dehub.io.evil.com/app');
    expect(withShareRef('https://dehub.io/r/ABC123')).toBe('https://dehub.io/r/ABC123');
    expect(withShareRef('https://dehub.io/app?ref=OTHER')).toBe('https://dehub.io/app?ref=OTHER');
  });

  it('does nothing without a code', () => {
    setShareRefCode(null);
    expect(getShareRefCode()).toBeNull();
    expect(withShareRef('https://dehub.io/app/post/12')).toBe('https://dehub.io/app/post/12');
  });

  it('rejects malformed codes and upper-cases valid ones', () => {
    setShareRefCode('bad code!');
    expect(getShareRefCode()).toBeNull();
    setShareRefCode('abc_12');
    expect(getShareRefCode()).toBe('ABC_12');
  });
});

it('preserves signup-only attribution when sharing a public live link', async () => {
  const url = 'https://riftn.com/app/post/1?c=2#chat';
  expect(withLiveShareRef(url, false)).toBe(url);
  const tagged = withLiveShareRef(url, true);
  expect(tagged).toBe('https://riftn.com/app/post/1?c=2&live_ref=ABC123#chat');
  expect(withShareRef(tagged)).toBe(tagged);
  await shareWithRef({ message: tagged }, undefined, 'live');
  expect(share).toHaveBeenCalledWith({ message: tagged });
  await shareWithRef({ message: url }, undefined, 'live');
  expect(share).toHaveBeenLastCalledWith({ message: url });
});

it('tags every link inside a message without swallowing trailing punctuation', () => {
  expect(withShareRefText('Look https://dehub.io/app/post/1. And https://dehub.io/@mal!'))
    .toBe('Look https://dehub.io/app/post/1?ref=ABC123. And https://dehub.io/@mal?ref=ABC123!');
  expect(withShareRefText('Join me on Riftn')).toBe('Join me on Riftn');
});

it('tags both the message and url fields', () => {
  expect(shareContentWithRef({ message: 'Post https://dehub.io/app/post/1', url: 'https://dehub.io/app/post/1' }))
    .toEqual({ message: 'Post https://dehub.io/app/post/1?ref=ABC123', url: 'https://dehub.io/app/post/1?ref=ABC123' });
});

it('shares the tagged content and records the channel', async () => {
  await shareWithRef({ message: 'https://dehub.io/app/post/1' }, undefined, 'post');
  expect(share).toHaveBeenCalledWith({ message: 'https://dehub.io/app/post/1?ref=ABC123' });
  expect(track).toHaveBeenCalledWith('share', { kind: 'post', channel: 'com.apple.UIKit.activity.Message', has_ref: true });
});

it('does not record a dismissed share', async () => {
  share.mockResolvedValueOnce({ action: Share.dismissedAction });
  await shareWithRef({ message: 'https://dehub.io/app' });
  expect(track).not.toHaveBeenCalled();
});

it('never tags shares in the App Store build', () => {
  mockAppStoreBuild = true;
  try {
    setShareRefCode('maldoteth');
    expect(getShareRefCode()).toBeNull();
    const url = 'https://riftn.com/app/post/1';
    expect(withLiveShareRef(url, true)).toBe(url);
  } finally {
    mockAppStoreBuild = false;
  }
});

it('shares the public card without an app escape, including signed-out shares', () => {
  const url = 'https://riftn.com/build?feature=a%2Fb&app=1&ref=ABC#top';
  expect(withShareRef(url, null)).toBe('https://riftn.com/build?feature=a%2Fb&ref=ABC#top');
  expect(withShareRef('https://riftn.com/build?app=1', null)).toBe('https://riftn.com/build');
  expect(withShareRef('https://example.org/?app=1', null)).toBe('https://example.org/?app=1');
});
