/**
 * Fraction earnings: every share of a post's earnings paid to the people
 * holding its fractions, one row per share. Same data as riftn.com/app/fraction-earnings,
 * from /api/fraction-earnings. Amounts are exact token strings.
 */
import { apiClient } from "../libs";

export type FractionEarningsRole = "holder" | "creator";

export interface FractionEarningPerson {
  address: string;
  username: string | null;
  displayName: string | null;
  avatarImageUrl: string | null;
}

export interface FractionEarning {
  id: string;
  tokenId: number;
  /** tip, ppv or ad */
  source: string;
  amount: string;
  fractions: number;
  supply: number;
  /** false = owed: the creator's balance was short, retried every 5 minutes. */
  paid: boolean;
  createdAt: string;
  post: { name: string; postType: string | null; deleted: boolean } | null;
  /** Holder view: the creator who paid it. Creator view: the holder who got it. */
  counterparty: FractionEarningPerson;
}

export interface FractionEarningsPage {
  symbol: string;
  role: FractionEarningsRole;
  totals: { paid: string; owed: string; shares: number; posts: number };
  items: FractionEarning[];
  nextBefore: string | null;
}

export async function getFractionEarnings(role: FractionEarningsRole, before?: string | null): Promise<FractionEarningsPage> {
  const qs = `role=${role}${before ? `&before=${encodeURIComponent(before)}` : ""}`;
  const res = await apiClient.get<FractionEarningsPage | { result: FractionEarningsPage }>(`/fraction-earnings?${qs}`, { quiet: true });
  return "result" in res ? res.result : res;
}
