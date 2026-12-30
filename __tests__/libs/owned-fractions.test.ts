import { bulkQuantity, filterOwned } from '../../libs/owned-fractions';

const p = (tokenId: string, postType: string | null) => ({ tokenId, chainId: 8453, postType });
const all = [p('1', 'feed-images'), p('2', 'video'), p('3', 'feed-audio'), p('4', 'feed-simple'), p('5', null), p('6', 'feed-images')];
const hidden = new Set(['8453:6']);
const ids = (list: { tokenId: string }[]) => list.map((x) => x.tokenId).join();

describe('owned fractions', () => {
  it('splits by kind and keeps hidden posts under Hidden only', () => {
    expect(ids(filterOwned(all, 'all', hidden, null))).toBe('1,2,3,4,5');
    expect(ids(filterOwned(all, 'photos', hidden, null))).toBe('1');
    expect(ids(filterOwned(all, 'videos', hidden, null))).toBe('2');
    expect(ids(filterOwned(all, 'music', hidden, null))).toBe('3');
    expect(ids(filterOwned(all, 'hidden', hidden, null))).toBe('6');
    expect(ids(filterOwned(all, 'earning', hidden, new Set(['4', '6'])))).toBe('4');
  });

  it('splits what is for sale from the rest, hidden posts in neither', () => {
    const asks = new Map([['8453:2', 5], ['8453:6', 5]]);
    expect(ids(filterOwned(all, 'sale', hidden, null, asks))).toBe('2');
    expect(ids(filterOwned(all, 'unsold', hidden, null, asks))).toBe('1,3,4,5');
  });

  it('sells a share of what is not listed yet, at least one', () => {
    expect(bulkQuantity(1000, 200, 0.5)).toBe(400);
    expect(bulkQuantity(2, 0, 0.25)).toBe(1);
    expect(bulkQuantity(100, 100, 1)).toBe(0);
  });
});
