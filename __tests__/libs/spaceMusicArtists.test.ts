import { spaceMusicArtists, spaceMusicChart } from '../../components/Home/spaceMusicArtists';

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

  it('moves only the nearest alternative for ranked pages and keeps every track', () => {
    const tracks = ['A', ' a ', 'A', 'B', 'C', 'A', 'A'].map((minter, id) => ({ id, minter }));
    for (const sortBy of ['views', 'likes']) {
      const expected = [0, 3, 1, 4, 2, 5, 6].map(i => tracks[i]);
      const first = spaceMusicArtists(tracks, { sortBy });
      expect(first).toEqual(expected);
      expect(spaceMusicArtists(tracks, { sortBy })).toEqual(first);
      expect(spaceMusicArtists(page, { sortBy }).map(row => row.id)).toEqual([0, 2, 1, 3, 4]);
    }
    expect(tracks.map(row => row.id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('does not group unknown artists or treat a missing identity as a different artist', () => {
    const rows = ['a', 'a', '', '', 'b', 'b', 'c'].map((minter, id) => ({ minter, id }));
    expect(spaceMusicArtists(rows, { sortBy: 'likes' }).map(row => row.id)).toEqual([0, 4, 1, 2, 3, 5, 6]);
  });

  it('keeps original ranks and leaves already separated artists in place', () => {
    const rows = ['a', 'A', 'b', 'c', 'a'].map((artist, i) => ({ artist, rank: i + 1 }));
    for (const sort of ['trending', 'popular', 'liked']) {
      const result = spaceMusicChart(rows, sort);
      expect(result.map(row => row.rank)).toEqual([1, 3, 2, 4, 5]);
      expect(result[1]).toBe(rows[2]);
      expect(spaceMusicChart(result, sort)).toEqual(result);
      expect(spaceMusicChart(rows.slice(0, 2), sort)).toEqual(rows.slice(0, 2));
    }
    for (const sort of ['new', 'week', 'views', 'played', 'voted']) {
      expect(spaceMusicChart(rows, sort)).toBe(rows);
    }
  });

  it('leaves scoped feeds, seeded shuffles and unrelated sorts alone', () => {
    for (const sortBy of ['views', 'likes', 'score', 'createdAt']) {
      for (const scope of [{ followingOnly: true }, { shuffleSeed: 'seed' }, { owner: 'a' }, { minter: 'a' }]) {
        expect(spaceMusicArtists(page, { sortBy, ...scope })).toBe(page);
      }
    }
    for (const sortBy of ['comments', 'tips', 'random', 'custom']) {
      expect(spaceMusicArtists(page, { sortBy })).toBe(page);
    }
  });
});
