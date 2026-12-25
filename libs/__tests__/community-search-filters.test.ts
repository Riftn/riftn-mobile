import { communityFilters, olderSearchRows, SEARCH_FILTERS } from '../community-search-filters';

describe('community search', () => {
  it('combines an author-independent keyword with a date range and a media filter', () => {
    expect(communityFilters('after:2026-03-01 before:2026-04-01 has:VIDEO trip is:pinned is:reply')).toEqual({
      after: '2026-03-01T00:00:00.000Z', before: '2026-04-01T00:00:00.000Z',
      type: 'video_note', text: 'trip', pinned: true, reply: true, edited: false, link: false,
    });
  });
  it('finds edits from one UTC day and preserves the other filters', () => {
    expect(communityFilters('IS:EDITED On:2028-02-29 has:image show')).toMatchObject({
      after: '2028-02-29T00:00:00.000Z', before: '2028-03-01T00:00:00.000Z',
      edited: true, type: 'image', text: 'show',
    });
    expect(communityFilters('on:2026-02-29').text).toBe('on:2026-02-29');
    expect(communityFilters('after:2026-04-01 on:2026-03-31').after).toBe('2026-04-01T00:00:00.000Z');
    expect(communityFilters('on:2026-12-31').before).toBe('2027-01-01T00:00:00.000Z');
  });
  it('includes lower IDs at the same instant without rounding or accepting filter syntax', () => {
    const at = '2026-12-01T11:00:00.123456+00:00';
    expect(olderSearchRows(at, 'a3-89')).toBe('created_at.lt.' + at + ',and(created_at.eq.' + at + ',id.lt.a3-89)');
    expect(olderSearchRows(at, 'id,foo')).toBeNull();
    expect(olderSearchRows(at + ')', 'a3-89')).toBeNull();
  });
  it('keeps invalid dates, unknown tokens and URL parts in the search text', () => {
    const query = 'after:2026-02-29 href:foo https://example.org/is:pinned';
    expect(communityFilters(query).text).toBe(query);
    expect(communityFilters('has:link foo%_').link).toBe(true);
    expect(communityFilters('has:link foo%_').text).toBe('foo%_');
    for (const token of SEARCH_FILTERS) expect(communityFilters(token).text).toBe('');
  });
});
