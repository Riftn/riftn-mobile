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

  it('saves separators before a repeat would be forced, keeping scores and ranks', () => {
    const tracks = ['A', 'B', ' b ', 'C', 'c', 'C'].map((artist, i) =>
      Object.freeze({ artist, minter: artist, rank: i + 1, score: 100 - i }));
    const expected = [0, 3, 1, 4, 2, 5].map(i => tracks[i]);
    for (const sort of ['trending', 'popular', 'liked']) {
      const result = spaceMusicChart(tracks, sort);
      expect(result.map(row => row.artist.trim().toUpperCase()).join('')).toBe('ACBCBC');
      result.forEach((row, i) => expect(row).toBe(expected[i]));
      expect(spaceMusicChart(tracks, sort)).toEqual(expected);
    }
    for (const sortBy of ['views', 'likes']) {
      expect(spaceMusicArtists(tracks, { sortBy })).toEqual(expected);
      expect(spaceMusicArtists(page, { sortBy }).map(row => row.id)).toEqual([0, 2, 1, 3, 4]);
    }
    expect(tracks.map(row => row.rank)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('moves the leader only when necessary and retains unavoidable repeats', () => {
    const ranks = (artists: string) => spaceMusicChart(
      [...artists].map((artist, i) => ({ artist, rank: i + 1 })), 'popular',
    ).map(row => row.rank);
    expect(ranks('BAA')).toEqual([2, 1, 3]);
    expect(ranks('BAAAA')).toEqual([2, 1, 3, 4, 5]);
    expect(ranks('AAAA')).toEqual([1, 2, 3, 4]);
    expect(ranks('')).toEqual([]);
  });

  it('keeps missing identities independent and in their original relative order', () => {
    const rows = ['a', 'A', undefined, ' ', 'b', 'b', 'c'].map((minter, id) => ({ minter, id }));
    expect(spaceMusicArtists(rows, { sortBy: 'likes' }).map(row => row.id)).toEqual([0, 2, 1, 3, 4, 6, 5]);
    const unknown = [{ artist: '' }, { artist: ' ' }, { artist: undefined }];
    expect(spaceMusicChart(unknown, 'trending')).toEqual(unknown);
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
