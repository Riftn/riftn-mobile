import { featuredListings, shopRows } from '../../libs/store-front';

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

describe('store front rows', () => {
  it('gives a store with several products its own row and shares the rest', () => {
    const from = (id: string, store: string) => item(id, store, { stores: { name: store } });
    const { fresh, shops, rest } = shopRows([from('a', 's1'), from('b', 's2'), from('c', 's1'), item('d', 's3'), item('e', 's3')], 2);
    expect(fresh.map((row) => row.id)).toEqual(['a', 'b']);
    expect(shops.map((shop) => [shop.id, shop.listings.map((row) => row.id)])).toEqual([['s1', ['a', 'c']]]);
    expect(rest.map((row) => row.id)).toEqual(['b', 'd', 'e']);
  });
});
