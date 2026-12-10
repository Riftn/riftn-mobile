import { storage } from '../../libs/storage';
import { feedPostBgEnabled, setFeedPostBgEnabled, subscribeFeedPostBg } from '../../libs/feed-post-bg-setting';

describe('post backgrounds in feeds setting', () => {
  beforeEach(() => storage.clearAll());

  it('is off until the reader turns it on', () => {
    expect(feedPostBgEnabled()).toBe(false);
    setFeedPostBgEnabled(true);
    expect(feedPostBgEnabled()).toBe(true);
    setFeedPostBgEnabled(false);
    expect(feedPostBgEnabled()).toBe(false);
  });

  it('tells listeners when it changes', () => {
    const listener = jest.fn();
    const off = subscribeFeedPostBg(listener);
    setFeedPostBgEnabled(true);
    off();
    setFeedPostBgEnabled(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
