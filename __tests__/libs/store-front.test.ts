import { featuredListings, shopInitials } from '../../libs/store-front';

const item = (id: string, store_id: string, change = {}) => ({ id, store_id, title: id, images: [`/${id}.jpg`], stock_quantity: null, ...change });

describe('store front banner', () => {
  it('takes the newest product with a photo from each store', () => {
    const rows = [item('a', 's1'), item('b', 's1'), item('c', 's2', { images: [] }), item('d', 's2'), item('e', 's3', { stock_quantity: 0 })];
    expect(featuredListings(rows).map((row) => row.id)).toEqual(['a', 'd']);
  });

  it('stops at the limit and copes with missing photos', () => {
    expect(featuredListings([item('a', '1'), item('b', '2'), item('c', '3')], 2)).toHaveLength(2);
    expect(featuredListings([item('a', '1', { images: null })])).toEqual([]);
  });
});

it('uses the first two words for an avatar, including non-Latin names', () => {
  expect(shopInitials('  blue  door studio ')).toBe('BD');
  expect(shopInitials('東京')).toBe('東');
});
