import { spaceMusicArtists } from '../../components/Home/spaceMusicArtists';

describe('Music grid artist spacing', () => {
  const page = ['A', ' a ', 'B', 'C', 'D'].map((minter, id) => ({ minter, id }));

  it('spreads a burst without dropping posts or mutating cached results', () => {
    const expected = [page[0], page[2], page[3], page[4], page[1]];
    expect(spaceMusicArtists(page)).toEqual(expected);
    expect(spaceMusicArtists(page, { sortBy: 'score' })).toEqual(expected);
    expect(page.map(item => item.id)).toEqual([0, 1, 2, 3, 4]);
  });

  it('keeps the filtered subset and uses handles when addresses are missing', () => {
    const rows = ['one', 'ONE', 'two'].map(minterUsername => ({ minterUsername }));
    expect(spaceMusicArtists(rows)).toEqual([rows[0], rows[2], rows[1]]);
    expect(spaceMusicArtists(rows.slice(0, 2))).toEqual(rows.slice(0, 2));
    expect(spaceMusicArtists([])).toEqual([]);
  });

  it('preserves explicit ordering and following filters', () => {
    for (const sortBy of ['views', 'likes', 'comments', 'tips', 'random', 'custom']) {
      expect(spaceMusicArtists(page, { sortBy })).toBe(page);
    }
    expect(spaceMusicArtists(page, { followingOnly: true })).toBe(page);
  });
});
