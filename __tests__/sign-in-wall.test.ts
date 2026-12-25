import { isSignInWall, noteSignInWall, onSignInWall, resetSignInWallForTests } from '../libs/sign-in-wall';
import { getUnifiedFeed } from '../services/feed.unified.service';

describe('sign-in wall', () => {
  afterEach(() => resetSignInWallForTests());

  it('spots the walled feed page and nothing else', () => {
    expect(isSignInWall({ result: [], signInRequired: true })).toBe(true);
    expect(isSignInWall({ result: [], pagination: { hasMore: false } })).toBe(false);
    expect(isSignInWall(undefined)).toBe(false);
  });

  it('asks for sign-in once a minute at most', () => {
    const seen = jest.fn();
    const off = onSignInWall(seen);
    noteSignInWall({ result: [] });
    noteSignInWall({ result: [], signInRequired: true });
    noteSignInWall({ result: [], signInRequired: true });
    off();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('asks the reader of a feed, and just ends a row that reads on by itself', async () => {
    const wall = { result: [], signInRequired: true, pagination: { page: 3, limit: 50, hasMore: false } };
    (global as any).fetch = jest.fn(async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => wall }));
    const seen = jest.fn();
    const off = onSignInWall(seen);
    const row = await getUnifiedFeed({ postType: 'video', limit: 50, page: 3 }, { sideRow: true });
    expect(row.pagination.hasMore).toBe(false);
    expect(seen).not.toHaveBeenCalled();
    await getUnifiedFeed({ limit: 20, page: 6 });
    off();
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
