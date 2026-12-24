import type { MarketOrder } from "../../services/nft-market.service";

/** What the seller kept of a sale: the price less Riftn's fee and the creator's royalty. */
export function orderNet(o: Pick<MarketOrder, "price" | "fee" | "royalty">): bigint {
  const net = BigInt(o.price || "0") - BigInt(o.fee || "0") - BigInt(o.royalty || "0");
  return net > 0n ? net : 0n;
}

export interface CoinTotal {
  key: string;
  chainId: number;
  currencySymbol: string;
  currencyDecimals: number;
  net: bigint;
  sales: number;
}

/** Your sales, newest first, and what you kept per chain and coin: different coins are never added up. */
export function soldOrders(orders: MarketOrder[]): { rows: MarketOrder[]; totals: CoinTotal[] } {
  const at = (o: MarketOrder) => Date.parse(o.filledAt ?? o.createdAt);
  const rows = [...new Map(orders.map((o) => [o.orderHash, o])).values()].sort((a, b) => at(b) - at(a));
  const totals = new Map<string, CoinTotal>();
  for (const o of rows) {
    const key = `${o.chainId}:${o.currency}`;
    const t = totals.get(key) ?? { key, chainId: o.chainId, currencySymbol: o.currencySymbol, currencyDecimals: o.currencyDecimals, net: 0n, sales: 0 };
    totals.set(key, { ...t, net: t.net + orderNet(o), sales: t.sales + 1 });
  }
  return { rows, totals: [...totals.values()].sort((a, b) => b.sales - a.sales) };
}
