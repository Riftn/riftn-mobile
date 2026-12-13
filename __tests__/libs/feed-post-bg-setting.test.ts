import { storage } from '../../libs/storage';
import { feedPostBgEnabled, setFeedPostBgEnabled, subscribeFeedPostBg } from '../../libs/feed-post-bg-setting';

describe('post backgrounds in feeds setting', () => {
  beforeEach(() => storage.clearAll());

  it('is on until the reader turns it off', () => {
    expect(feedPostBgEnabled()).toBe(true);
    setFeedPostBgEnabled(false);
    expect(feedPostBgEnabled()).toBe(false);
    setFeedPostBgEnabled(true);
    expect(feedPostBgEnabled()).toBe(true);
  });

  it('tells listeners when it changes', () => {
    const listener = jest.fn();
    const off = subscribeFeedPostBg(listener);
    setFeedPostBgEnabled(false);
    off();
    setFeedPostBgEnabled(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
