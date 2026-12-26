import { placeQueuedBoosts } from '../../components/Home/placeQueuedBoosts';
import { spaceHomeAuthors } from '../../components/Home/spaceHomeAuthors';

type Post = { id: number; by: string; page: number };
// Home gets about ten posts a time, fewer once muted and over-quota posts are out.
const feed = (sizes: number[], authors: string): Post[] => {
  let id = 0;
  return sizes.flatMap((size, page) => Array.from({ length: size }, () => ({ id, by: authors[id++ % authors.length], page })));
};
const order = (posts: Post[]) => spaceHomeAuthors(posts, post => post.by, post => post.page);
const pagesOf = (posts: Post[], count: number) => posts.filter(post => post.page < count);

describe('Home keeps posts where they are when more load', () => {
  it.each([
    ['one busy author', [5, 10, 8, 20], 'AABAACAAAD'],
    ['two authors', [7, 3, 12], 'AAAB'],
    ['long pages', [30, 25], 'AABBC'],
  ])('only adds below: %s', (_name, sizes, authors) => {
    const posts = feed(sizes, authors);
    for (let count = 1; count < sizes.length; count++) {
      const before = order(pagesOf(posts, count));
      expect(order(pagesOf(posts, count + 1)).slice(0, before.length)).toEqual(before);
    }
    expect(order(posts).map(post => post.id).sort((a, b) => a - b)).toEqual(posts.map(post => post.id));
  });

  it('still keeps one author apart across the page edge', () => {
    const posts = [['A', 0], ['B', 0], ['C', 0], ['C', 1], ['D', 1], ['E', 1]].map(([by, page], id) => ({ id, by, page }) as Post);
    expect(order(posts).map(post => post.by).join('')).toBe('ABCDEC');
  });

  it('keeps a boost waiting until its place is loaded', () => {
    const posts = Array.from({ length: 12 }, (_, i) => `p${i}`);
    const boosts = ['b1', 'b2', 'b3'];
    const first = placeQueuedBoosts(posts.slice(0, 5), boosts, true);
    expect(first).toEqual(['p0', 'p1', 'p2', 'b1', 'p3', 'p4']);
    expect(placeQueuedBoosts(posts, boosts, true).slice(0, first.length)).toEqual(first);
    expect(placeQueuedBoosts(posts.slice(0, 5), boosts, false)).toEqual([...first, 'b2', 'b3']);
    expect(placeQueuedBoosts(posts, [], true)).toBe(posts);
  });
});
