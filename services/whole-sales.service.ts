import { apiClient } from "../libs/api.client";

/**
 * Whole-post sales: all 1,000 fractions of a post sold as one lot for tokens,
 * at a fixed price or in an auction of 1, 3 or 7 days with an optional Buy
 * now. Bids are held until the seller sends the fractions; the one outbid
 * gets their tokens back at once. Mirrors web src/lib/api/dehub/whole-sales.ts.
 */
export interface WholeSale {
  id: string;
  tokenId: string;
  chainId: number;
  seller: string;
  mode: "fixed" | "auction";
  startPrice: string | null;
  buyNowPrice: string | null;
  days: number;
  endsAt: string | null;
  status: "live" | "won" | "paid" | "expired" | "cancelled" | "refunded";
  bidCount: number;
  topBid: string | null;
  topBidder: string | null;
  minNextBid: string | null;
  winner: string | null;
  winPrice: string | null;
  wonAt: string | null;
  deliverBy: string | null;
  paidAt: string | null;
  post: { title?: string; imageUrl?: string; creatorUsername?: string; postType?: string } | null;
  createdAt: string;
  bids: { bidder: string; amount: string; buyNow: boolean; at: string }[];
}

export function listWholeSales(params: { status?: "live" | "open" | "all"; tokenId?: string } = {}): Promise<{ sales: WholeSale[] }> {
  const q = new URLSearchParams({ status: params.status ?? "live" });
  if (params.tokenId) q.set("tokenId", params.tokenId);
  return apiClient.fetch(`/fraction-sales?${q.toString()}`, { isAuthRequired: false, quiet: true });
}

export function getWholeSale(id: string): Promise<{ sale: WholeSale }> {
  return apiClient.fetch(`/fraction-sales/${encodeURIComponent(id)}`, { isAuthRequired: false, quiet: true });
}

export function createWholeSale(body: {
  tokenId: string; chainId?: number; startPrice?: string; buyNowPrice?: string; days: 1 | 3 | 7;
  post?: { title?: string; imageUrl?: string; creatorUsername?: string; postType?: string };
}): Promise<{ ok: true; sale: WholeSale }> {
  return apiClient.post("/fraction-sales", body);
}

export function bidWholeSale(id: string, body: { amount?: string; buyNow?: boolean }): Promise<{
  ok: true; won: boolean; amount: string; sale: WholeSale; balance: string;
}> {
  return apiClient.post(`/fraction-sales/${encodeURIComponent(id)}/bid`, body);
}

export function cancelWholeSale(id: string): Promise<{ ok: true; sale: WholeSale }> {
  return apiClient.post(`/fraction-sales/${encodeURIComponent(id)}/cancel`, {});
}

export function checkWholeSale(id: string): Promise<{ ok: true; status: string; held: number | null }> {
  return apiClient.post(`/fraction-sales/${encodeURIComponent(id)}/check`, {});
}
