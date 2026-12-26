import { fractionAsks, nftAsks, nftKey, postAsks } from "../../libs/my-asks";

const nft = { chainId: 8453, contract: '0xAB', tokenId: '7' };
const eth = { currencyDecimals: 18, currencySymbol: 'ETH' };

describe('what you own that is for sale', () => {
  it('shows the lowest price of one fraction and skips sold listings', () => {
    const l = (price: number, status = 'active') => ({ token_id: '9', chain_id: 8453, price_per_fraction: price, status });
    expect([...fractionAsks([l(30), l(25), l(1, 'sold')])]).toEqual([['8453:9', 25]]);
  });

  it('finds an NFT whatever the case of its contract, lowest price first', () => {
    const asks = nftAsks([
      { ...nft, ...eth, price: '300', status: 'active' },
      { ...nft, contract: '0xab', ...eth, price: '200', status: 'active' },
      { ...nft, ...eth, price: '1', status: 'cancelled' },
    ], []);
    expect(asks.get(nftKey(nft))?.amount).toBe('200');
  });

  it('shows the top bid of a running auction, or its starting price', () => {
    const a = { ...nft, ...eth, startPrice: '50', status: 'live' };
    expect(nftAsks([], [{ ...a, topBid: '80' }]).get(nftKey(nft))?.amount).toBe('80');
    expect(nftAsks([], [a]).get(nftKey(nft))?.amount).toBe('50');
    expect(nftAsks([], [{ ...a, status: 'ended' }]).size).toBe(0);
  });

  it('puts the NFT market price of a post on its fractions, and leaves other collections out', () => {
    const asks = nftAsks([
      { ...nft, ...eth, price: '250', status: 'active' },
      { ...nft, contract: '0xCD', tokenId: '8', ...eth, price: '9', status: 'active' },
    ], []);
    expect([...postAsks(asks, { 8453: '0xAb' })]).toEqual([['8453:7', { amount: '250', decimals: 18, symbol: 'ETH' }]]);
  });
});
