import { adInterval, keepSeen, withAds } from '../../libs/feedAds';

type Row = { id: string; __synthetic?: string };
const posts = (from: number, to: number): Row[] => Array.from({ length: to - from + 1 }, (_, i) => ({ id: `p${from + i}` }));
const place = (rows: Row[], ads: string[], every = 8) => withAds(rows, ads, every, (id): Row => ({ id, __synthetic: 'ad' })).map((row) => row.id);

describe('ads in the home feed', () => {
  it('puts one ad after every eight posts', () => {
    const out = place([{ id: 'head', __synthetic: 'header' }, ...posts(1, 20)], ['a', 'b', 'c']);
    expect(out.indexOf('a')).toBe(9);
    expect(out.slice(out.indexOf('b') - 1, out.indexOf('b') + 2)).toEqual(['p16', 'b', 'p17']);
    expect(out).not.toContain('c');
  });
  it('waits for the next post when a rail follows', () => {
    const out = place([...posts(1, 8), { id: 'shorts', __synthetic: 'shorts' }, ...posts(9, 12)], ['a']);
    expect(out.slice(7, 12)).toEqual(['p8', 'shorts', 'p9', 'a', 'p10']);
  });
  it('leaves a short feed and a feed without ads alone', () => {
    expect(place(posts(1, 8), ['a'])).not.toContain('a');
    expect(place(posts(1, 20), [])).toHaveLength(20);
  });
  it('shows half as many when the reader asked for fewer', () => {
    expect([adInterval(undefined), adInterval('fewer')]).toEqual([8, 16]);
  });
  it('keeps an ad that was seen in its place', () => {
    expect(keepSeen(['a', 'b'], ['c', 'd'], (ad) => ad === 'a')).toEqual(['a', 'c', 'd']);
    const same = ['a', 'b'];
    expect(keepSeen(same, same, () => false)).toEqual(same);
  });
});
