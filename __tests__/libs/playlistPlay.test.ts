jest.mock('../../services/bookmark.service', () => ({ getFolderItems: jest.fn(), getPublicPlaylistItems: jest.fn() }));

import { playlistMedia, loadAllPublicPlaylistItems } from '../../libs/playlistPlay';
import { getPublicPlaylistItems } from '../../services/bookmark.service';

// Rows as the bookmark service hands them over: the post flattened to the root.
const song = (tokenId: number, extra: Record<string, unknown> = {}) => ({
  tokenId, postType: 'feed-audio', audioUrl: `feed-audio/${tokenId}-audio.mp3`, name: `Track ${tokenId}`,
  minterDisplayName: 'nick', plansDetails: [], streamInfo: { isLockContent: false }, ...extra,
}) as any;
const video = (tokenId: number, extra: Record<string, unknown> = {}) => ({ tokenId, postType: 'video', name: `Clip ${tokenId}`, ...extra }) as any;

describe('playlistMedia', () => {
  it('turns music into corner player tracks and keeps videos for the viewer, in order', () => {
    const { tracks, videos } = playlistMedia([song(1), video(3), song(2), video(3), video(4)], 'Audio post', 'Riftn creator');
    expect(tracks.map((t) => t.tokenId)).toEqual(['1', '2']);
    expect(tracks[0].audioUrl).toMatch(/feed-audio\/1-audio\.mp3$/);
    expect(tracks[0].artist).toBe('nick');
    expect(videos.map((v: any) => v.tokenId)).toEqual([3, 4]);
  });

  it('leaves out paid, held, members-only, private, mature and unready posts', () => {
    const { tracks, videos } = playlistMedia([
      song(1, { streamInfo: { isLockContent: true } }),
      song(2, { plansDetails: [{ id: 1 }] }),
      song(3, { visibility: 'followers' }),
      video(4, { contentRating: 'mature' }),
      video(5, { streamInfo: { isPayPerView: true } }),
      video(6, { transcodingStatus: 'pending' }),
      video(7, { postType: 'live' }),
    ], 'Audio post', 'Riftn creator');
    expect(tracks).toHaveLength(0);
    expect(videos).toHaveLength(0);
  });
});

describe('loadAllPublicPlaylistItems', () => {
  it('follows the cursor to the end of the playlist', async () => {
    (getPublicPlaylistItems as jest.Mock)
      .mockResolvedValueOnce({ result: [song(1), song(2)], hasMore: true, nextCursor: 'c1' })
      .mockResolvedValueOnce({ result: [song(3)], hasMore: false, nextCursor: null });
    const rows = await loadAllPublicPlaylistItems('0xabc', 'p1');
    expect(rows.map((r: any) => r.tokenId)).toEqual([1, 2, 3]);
    expect((getPublicPlaylistItems as jest.Mock).mock.calls[1][2]).toEqual({ limit: 50, cursor: 'c1' });
  });
});
