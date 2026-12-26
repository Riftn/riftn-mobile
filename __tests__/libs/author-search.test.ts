import { byAuthor, parseAuthorSearch, scopeSearchPage } from '../../libs/author-search';

it('keeps the whole keyword phrase and normalizes the leading handle', () => {
  expect(parseAuthorSearch('  @DJ_7   summer mix  ')).toEqual({ author: 'dj_7', keywords: 'summer mix' });
  expect(parseAuthorSearch('@d x')).toEqual({ author: 'd', keywords: 'x' });
});

it.each(['@dj ', 'summer @dj', 'dj@example.org mix', '@@dj mix', '@dj! mix', 'summer mix'])(
  'leaves ordinary searches unchanged for %s', query => {
    expect(parseAuthorSearch(query)).toBeNull();
  },
);

it('only keeps exact author matches from the visible page, without changing access flags', () => {
  const flat = { minterUsername: 'DJ', isUnlocked: false };
  const nested = { minterUser: { username: '@Dj' } };
  const others = [
    { minterUsername: 'dj2' },
    { minterUser: { username: null }, displayName: 'dj', description: '@dj' },
  ];
  expect(byAuthor([...others, flat, nested], 'dj')).toEqual([flat, nested]);
  expect(byAuthor(others, 'dj')).toEqual([]);
});

it('keeps later pages reachable without showing other authors or global counts', () => {
  const pagination = { page: 1, limit: 1, totalCount: 2, totalPages: 2, hasMore: true };
  const page = {
    status: true,
    accounts: { items: [{ address: 'other' }], pagination },
    content: { items: [{ tokenId: 1, minterUsername: 'other' }], pagination },
  };
  expect(scopeSearchPage(page, 'dj')).toEqual({
    status: true,
    accounts: null,
    content: { items: [], pagination: { ...pagination, totalCount: 0 } },
  });
  expect(page.content.items).toHaveLength(1);
});
