import { nftMarket } from "../../services/nft-market.service";
import { collect } from "../../services/collect.service";

type Asset = { chainId: number; contract: string; tokenId: string; postTokenId?: string };
const pending = new Set<string>();

// Lock before the first read, across both forms and all members of a bundle.
export async function withSaleCheck<T>(assets: Asset[], message: string, submit: () => Promise<T>): Promise<T> {
  const keys = assets.map(a => [a.chainId, a.contract.toLowerCase(), BigInt(a.tokenId)].join('/'));
  if (new Set(keys).size !== keys.length || keys.some(key => pending.has(key))) throw new Error(message);
  keys.forEach(key => pending.add(key));
  try {
    await Promise.all(assets.map(async ({ chainId, contract, tokenId, postTokenId }) => {
      const detail = await nftMarket.nft(chainId, contract, tokenId);
      if (!detail.isDehub && !postTokenId) return;
      const id = postTokenId || tokenId;
      const edition = (await collect.editions([id])).items?.[id];
      if (edition && edition.supply > 1) return;
      if (detail.listings.some(order => order.status === 'active')) throw new Error(message);
      const { auction } = await collect.auctionForNft(chainId, contract, tokenId);
      if (auction?.status === 'live') throw new Error(message);
    }));
    return await submit();
  } finally {
    keys.forEach(key => pending.delete(key));
  }
}
