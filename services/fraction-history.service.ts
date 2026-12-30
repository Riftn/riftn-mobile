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

export interface CommunityOwnership {
  /** Average share held by people other than the creator, 0 to 100. */
  percent: number;
  fractions: number;
  owners: number;
  creators: number;
}

/** Null while the chain could not be read yet. */
export async function getCommunityOwnership(): Promise<CommunityOwnership | null> {
  const res = await apiClient.get<any>("/fractions/community-ownership");
  const out = res?.data?.result ?? res?.result;
  return typeof out?.percent === "number" ? (out as CommunityOwnership) : null;
}
