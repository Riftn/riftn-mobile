import { apiClient } from "../libs";

export type FractionMoveKind = "trade" | "gift" | "swap" | "transfer";

export interface FractionMove {
  from: string;
  to: string;
  quantity: number;
  at: string;
  kind: FractionMoveKind;
  pricePerFraction?: number;
  txHash?: string;
}

export interface FractionHistoryNode {
  address: string;
  parent: string | null;
  balance: number;
  via: FractionMove | null;
  received: FractionMove[];
  username: string | null;
  displayName: string | null;
  avatar: string | null;
}

export interface FractionHistory {
  tokenId: number;
  chainId: number;
  supply: number;
  creator: string;
  balancesKnown: boolean;
  untracked: number;
  nodes: FractionHistoryNode[];
}

/** A post's fraction ownership as a family tree (creator on top). Same endpoint as web. */
export async function getFractionHistory(tokenId: number | string): Promise<FractionHistory> {
  const res = await apiClient.get<any>(`/fractions/${encodeURIComponent(String(tokenId))}/history`);
  return (res?.data?.result ?? res?.result) as FractionHistory;
}
