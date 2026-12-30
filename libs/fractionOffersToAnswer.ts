interface Offer {
  token_id: string;
  chain_id?: number | null;
  buyer_address: string;
  quantity: number;
}

interface Position {
  tokenId: string | number;
  chainId: number;
  balance: number;
}

/**
 * Every offer you can answer: the ones made to you, then the ones made to any
 * holder of a post you hold enough of to sell.
 */
export function offersToAnswer<T extends Offer>(
  offers: { received: T[]; open?: T[] } | undefined,
  positions: Position[],
  wallet: string | null | undefined,
): T[] {
  if (!offers) return [];
  const me = String(wallet ?? "").toLowerCase();
  const held = new Map(positions.map((p) => [`${p.chainId}:${p.tokenId}`, p.balance]));
  const open = (offers.open ?? []).filter(
    (o) =>
      o.buyer_address.toLowerCase() !== me &&
      (held.get(`${Number(o.chain_id) || 8453}:${o.token_id}`) ?? 0) >= o.quantity,
  );
  return [...offers.received, ...open];
}
