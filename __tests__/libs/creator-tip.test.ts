import { pickCreatorTip, tipDue, tipWeek, type TipPost } from '../../libs/creator-tip';

const NOW = Date.UTC(2026, 11, 22, 12);
const post = (over: Partial<TipPost>, i: number): TipPost => ({
  postType: 'video', videoDuration: 20, views: 100, createdAt: new Date(NOW - (3 + i) * 86_400_000).toISOString(), ...over,
});
const many = (n: number, over: Partial<TipPost>) => Array.from({ length: n }, (_, i) => post(over, i));

describe('creator tip', () => {
  it('names the side that does better, with its own numbers', () => {
    const tip = pickCreatorTip([...many(5, { videoDuration: 12, views: 300 }), ...many(4, { videoDuration: 90, views: 100 })], NOW);
    expect(tip).toMatchObject({ kind: 'short', times: 3, better: { views: 300, posts: 5 }, other: { group: 'long', views: 100, posts: 4 } });
  });
  it('one viral post does not make a pattern', () => {
    expect(pickCreatorTip([...many(4, { views: 100 }), post({ views: 90_000 }, 1), ...many(5, { videoDuration: 90, views: 100 })], NOW)).toBeNull();
  });
  it('stays quiet with too few posts, close results or posts from today', () => {
    expect(pickCreatorTip([...many(3, { views: 900 }), ...many(9, { videoDuration: 90 })], NOW)).toBeNull();
    expect(pickCreatorTip([...many(5, { views: 110 }), ...many(5, { videoDuration: 90 })], NOW)).toBeNull();
    const today = new Date(NOW - 3_600_000).toISOString();
    expect(pickCreatorTip([...many(5, { views: 900, createdAt: today }), ...many(5, { videoDuration: 90 })], NOW)).toBeNull();
    expect(pickCreatorTip([], NOW)).toBeNull();
  });
  it('comes once a week, or every fourth week, and stays closed', () => {
    const week = tipWeek(NOW);
    expect(tipDue('week', 0, NOW)).toBe(true);
    expect(tipDue('week', week, NOW)).toBe(false);
    expect(tipDue('week', week, NOW + 7 * 86_400_000)).toBe(true);
    expect(tipDue('off', 0, NOW)).toBe(false);
    expect([0, 1, 2, 3].filter((w) => tipDue('month', 0, NOW + w * 7 * 86_400_000))).toHaveLength(1);
  });
});
