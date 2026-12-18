import { communityFilters, SEARCH_FILTERS } from '../community-search-filters';

describe('community search', () => {
  it('combines an author-independent keyword with a date range and a media filter', () => {
    expect(communityFilters('after:2026-03-01 before:2026-04-01 has:VIDEO trip is:pinned is:reply')).toEqual({
      after: '2026-03-01T00:00:00.000Z', before: '2026-04-01T00:00:00.000Z',
      type: 'video_note', text: 'trip', pinned: true, reply: true, link: false,
    });
  });
  it('keeps invalid dates, unknown tokens and URL parts in the search text', () => {
    const query = 'after:2026-02-29 href:foo https://example.org/is:pinned';
    expect(communityFilters(query).text).toBe(query);
    expect(communityFilters('has:link foo%_').link).toBe(true);
    expect(communityFilters('has:link foo%_').text).toBe('foo%_');
    for (const token of SEARCH_FILTERS) expect(communityFilters(token).text).toBe('');
  });
});
