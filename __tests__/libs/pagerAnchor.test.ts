import { pagerAnchor } from '../../libs/pagerAnchor';

const at = (before: string, after: string, index: number) => pagerAnchor([...before], [...after], index, key => key);

describe('pagerAnchor', () => {
  it('follows the post on screen when earlier ones leave or arrive', () => {
    expect(at('abcde', 'acde', 3)).toBe(2);
    expect(at('abcde', 'xabcde', 3)).toBe(4);
    expect(at('abcde', 'abcdef', 3)).toBe(3);
  });
  it('shows the following post when the one on screen is removed', () => {
    expect(at('abcde', 'abde', 2)).toBe(2);
    expect(at('abcde', 'bde', 2)).toBe(1);
    expect(at('abc', 'ab', 2)).toBe(1);
    expect(at('a', '', 0)).toBe(0);
  });
});
