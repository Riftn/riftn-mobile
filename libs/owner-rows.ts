import type { FractionHistory, FractionHistoryNode } from "../services/fraction-history.service";

export interface OwnerRow extends Pick<FractionHistoryNode, "address" | "username" | "displayName" | "avatar" | "balance"> {
  /** Share of the whole NFT, 0 to 100. */
  percent: number;
}

/**
 * Who owns an NFT now, biggest share first, and who owned some before.
 * Null while the chain could not be read: nobody is called a past owner on a guess.
 */
export function ownerRows(history: Pick<FractionHistory, "supply" | "balancesKnown" | "nodes"> | null | undefined): { now: OwnerRow[]; past: OwnerRow[] } | null {
  if (!history?.balancesKnown) return null;
  const supply = history.supply > 0 ? history.supply : 1;
  const row = (n: FractionHistoryNode): OwnerRow => ({
    address: n.address,
    username: n.username,
    displayName: n.displayName,
    avatar: n.avatar,
    balance: n.balance,
    percent: Math.round((n.balance / supply) * 1000) / 10,
  });
  return {
    now: history.nodes.filter((n) => n.balance > 0).sort((a, b) => b.balance - a.balance).map(row),
    past: history.nodes.filter((n) => n.balance <= 0).sort((a, b) => (b.via?.at ?? "").localeCompare(a.via?.at ?? "")).map(row),
  };
}
