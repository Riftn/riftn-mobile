/**
 * What you own that is up for sale, with its asking price, so Owned can mark
 * it and filter by it. Twin of riftn-web src/lib/market/my-asks.ts.
 */
import { cardKey } from "./hidden-cards";

export interface NftAsk { amount: string; decimals: number; symbol: string }
interface NftRef { chainId: number; contract: string; tokenId: string }
interface Order extends NftRef { price: string; currencyDecimals: number; currencySymbol: string; status: string }
interface LiveAuction extends NftRef { startPrice: string; topBid?: string | null; currencyDecimals: number; currencySymbol: string; status: string }

export const nftKey = (n: NftRef) => `${n.chainId}:${n.contract.toLowerCase()}:${n.tokenId}`;

/** NFTs by key. An auction shows its top bid; of several prices in one currency the lowest wins. */
export function nftAsks(orders: Order[], auctions: LiveAuction[]): Map<string, NftAsk> {
  const asks = new Map<string, NftAsk>();
  const add = (n: NftRef, ask: NftAsk) => {
    const key = nftKey(n);
    const had = asks.get(key);
    if (had && (had.symbol !== ask.symbol || BigInt(had.amount) <= BigInt(ask.amount))) return;
    asks.set(key, ask);
  };
  for (const a of auctions) {
    if (a.status === "live") add(a, { amount: a.topBid ?? a.startPrice, decimals: a.currencyDecimals, symbol: a.currencySymbol });
  }
  for (const o of orders) {
    if (o.status === "active") add(o, { amount: o.price, decimals: o.currencyDecimals, symbol: o.currencySymbol });
  }
  return asks;
}

/** Fractions by card key: the lowest price one fraction is up for. */
export function fractionAsks(listings: { token_id: string; chain_id: number; price_per_fraction: number; status: string }[]): Map<string, number> {
  const asks = new Map<string, number>();
  for (const l of listings) {
    if (l.status !== "active") continue;
    const key = cardKey({ tokenId: String(l.token_id), chainId: l.chain_id });
    const price = Number(l.price_per_fraction);
    asks.set(key, Math.min(asks.get(key) ?? price, price));
  }
  return asks;
}

/** Fractions by card key: how many of them wait for a buyer, so can't be sent. */
export function fractionsListed(listings: { token_id: string; chain_id: number; quantity: number; filled_quantity: number; status: string }[]): Map<string, number> {
  const listed = new Map<string, number>();
  for (const l of listings) {
    if (l.status !== "active") continue;
    const key = cardKey({ tokenId: String(l.token_id), chainId: l.chain_id });
    listed.set(key, (listed.get(key) ?? 0) + l.quantity - l.filled_quantity);
  }
  return listed;
}

/** Prices of whole posts on the NFT market, by card key, so the fractions list can show them too. */
export function postAsks(asks: Map<string, NftAsk>, postContracts: Readonly<Record<number, string>>): Map<string, NftAsk> {
  const out = new Map<string, NftAsk>();
  for (const [key, ask] of asks) {
    const [chainId, contract, tokenId] = key.split(":");
    if (postContracts[Number(chainId)]?.toLowerCase() === contract) out.set(cardKey({ chainId, tokenId }), ask);
  }
  return out;
}
