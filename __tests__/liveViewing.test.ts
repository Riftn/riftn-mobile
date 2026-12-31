import { badgeTierFor } from '../lib/badges';
import { behindLive, isBehindLive, liveStep } from '../lib/liveRewind';
import { toChatLines } from '../services/liveChat.service';
import { getComments } from '../services/comments.service';
import { heartLive, isPostLiked } from '../services/engagement.service';
import { apiClient } from '../lib/api.client';

const lock = { tier: 'Crocodile', requirement: 1_000_000 };

describe('badges beside names', () => {
  it('shows the Superpowers team badge over the personal one', () => {
    expect(badgeTierFor({ badgeBalance: 17_425_590, badgeLock: lock })).toBe('Killer Whale');
    const [line] = toChatLines([{ id: '1', content: 'hi', sender: { username: 'usd', badgeBalance: 17_425_590, badgeLock: lock } }]);
    expect(line.tier).toBe('Killer Whale');
  });
  it('keeps an earned tier only while the balance still covers it', () => {
    expect(badgeTierFor({ badgeBalance: 600_000, badgeLock: { tier: 'Crocodile', requirement: 500_000 } })).toBe('Crocodile');
    expect(badgeTierFor({ badgeBalance: 600_000, badgeLock: lock })).toBe('Octopus');
  });
  it('shows none for a small, hidden or unknown holder', () => {
    expect(badgeTierFor({ badgeBalance: 460, badgeLock: null })).toBeNull();
    expect(badgeTierFor({ badgeBalance: 60_000_000, hideBadgeAndBalance: true })).toBeNull();
    expect(badgeTierFor(undefined)).toBeNull();
  });
  it('honours a tier given by name', () => {
    expect(badgeTierFor({ username: '@MalDotEth' })).toBe('Megalodon');
  });
  it('is on comments too', async () => {
    jest.spyOn(apiClient, 'get').mockResolvedValue({ result: { items: [
      { id: '1', content: 'hey', createdAt: '', user: { badgeBalance: 17_425_590, badgeLock: lock }, writor: { username: 'usd' } },
    ] } });
    expect((await getComments(1))[0].tier).toBe('Killer Whale');
  });
});

describe('rewinding a live', () => {
  it('counts the usual delay as live', () => {
    expect(behindLive(6, 6)).toBe(0);
    expect(behindLive(30, 6)).toBe(24);
    expect(behindLive(null, 6)).toBe(0);
    expect(isBehindLive(1)).toBe(false);
    expect(isBehindLive(24)).toBe(true);
  });
  it('never leaves the part of the broadcast still kept', () => {
    expect(liveStep(-10, 300, 0)).toBe(-10);
    expect(liveStep(-10, 9, 0)).toBe(-5);
    expect(liveStep(-10, 2, 0)).toBeCloseTo(0);
    expect(liveStep(10, 300, 4)).toBe(4);
    expect(liveStep(10, 300, 0)).toBe(0);
  });
});

describe('liking a live', () => {
  it('sends the heart to the room of the stream', async () => {
    const post = jest.spyOn(apiClient, 'post').mockResolvedValue({});
    await heartLive('6b2a4fff87f2a1d10d58bcd3');
    expect(post).toHaveBeenCalledWith('/live/6b2a4fff87f2a1d10d58bcd3/reaction', { reactionType: 'HEART' });
  });
  it('reads whether the post is already liked', async () => {
    jest.spyOn(apiClient, 'get').mockResolvedValue({ result: { isLiked: true } });
    await expect(isPostLiked(7)).resolves.toBe(true);
  });
});
