import { homeRows } from '../lib/homeRows';
import type { FeedItem } from '../services/feed.service';

const video = (tokenId: number | string): FeedItem => ({ postType: 'video', tokenId });

describe('TV Home rows', () => {
  it('keeps New ranked, then unique clips, then only unseen followed posts', () => {
    const fresh = [video(8), video(0), video('8'), video(4)];
    const clip = { ...video(3), postType: 'short' };
    const clips = [video('0'), clip, clip];
    const following = [video(9), video('3'), video(4), video('9'), video(1)];
    expect(homeRows(fresh, clips, following)).toEqual({
      freshItems: [video(8), video(0), video(4)],
      clipItems: [clip],
      followingItems: [video(9), video(1)],
    });
  });

  it('handles empty, single and fully overlapping feeds without filler', () => {
    const one = [video(1)];
    expect(homeRows([], [], [])).toEqual({ freshItems: [], clipItems: [], followingItems: [] });
    expect(homeRows([], [], one).followingItems).toEqual(one);
    expect(homeRows(one, one, one)).toEqual({ freshItems: one, clipItems: [], followingItems: [] });
  });

  it('filters unplayable posts before matching and never fills public rows from follows', () => {
    const locked = { ...video(7), streamInfo: { isLockContent: true } };
    expect(homeRows([locked], [{}], [locked, video(7)])).toEqual({
      freshItems: [], clipItems: [], followingItems: [video(7)],
    });
  });

  it('matches legacy playback paths without collapsing posts with the same title', () => {
    const legacy = { name: 'Clip', videoUrl: 'streams/video/12' };
    const other = { name: 'Clip', videoUrl: 'videos/13.mp4' };
    expect(homeRows([video(12)], [legacy], [legacy, other, other]).followingItems).toEqual([other]);
  });

  it('mixes older follows by creation date without mutating the response or moving undated items', () => {
    const dated = [4, 2, 5, 1, 3].map(day => ({
      ...video(day), createdAt: `2026-01-0${day}T00:00:00Z`,
    }));
    const items = [video(6), ...dated, { ...video(7), createdAt: 'invalid' }];
    Object.freeze(items);
    const result = homeRows([], [], items).followingItems;
    expect(result.map(item => item.tokenId)).toEqual([6, 5, 4, 1, 3, 2, 7]);
  });

  it('keeps server order when dates tie or are absent', () => {
    const undated = [9, 8, 3, 2].map(video);
    const items = undated.map(item => ({ ...item, createdAt: '2026-01-01' }));
    expect(homeRows([], [], items).followingItems).toEqual(items);
    expect(homeRows([], [], undated).followingItems).toEqual(undated);
  });
});
