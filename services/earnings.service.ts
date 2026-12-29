/**
 * Money > Earnings: every income source, fees, fraction holders and net.
 * Same API and shapes as riftn-web src/lib/api/dehub/earnings.ts.
 */
import { apiClient } from "../libs";
import type { PostKind } from "../libs/earnings-insights";

export const EARNING_SOURCES = [
  "tips", "ppv", "subscriptions", "ads", "fractionSales", "fractionShares",
  "shop", "affiliate", "bounties", "storage", "rewards",
] as const;
export type EarningSource = (typeof EARNING_SOURCES)[number];

/** A Transactions filter: one source, or "fractions" = sales and holdings together. Same as web. */
export type EarningFilter = EarningSource | "fractions";
export const FRACTION_SOURCES: readonly EarningSource[] = ["fractionSales", "fractionShares"];
export const filterSources = (f: EarningFilter | null | undefined): readonly EarningSource[] | null =>
  !f ? null : f === "fractions" ? FRACTION_SOURCES : [f];
const filterParam = (f: EarningFilter | null | undefined) => filterSources(f)?.join(",") ?? undefined;

export interface EarningsTotals {
  gross: number;
  fees: number;
  holders: number;
  net: number;
  pending: number;
  count: number;
  payers: number;
}

export interface EarningsPost {
  tokenId: number;
  name: string;
  postType: string | null;
  mine: boolean;
  deleted: boolean;
}

export interface EarningsSummary {
  timeZone: string;
  range: { from: string; to: string; days: number; all: boolean };
  previousRange: { from: string; to: string } | null;
  totals: EarningsTotals;
  previous: EarningsTotals | null;
  lifetime: EarningsTotals & { since: string | null };
  balance: { available: number; staked: number };
  sources: Array<EarningsTotals & { source: EarningSource }>;
  granularity: "day" | "month";
  buckets: Array<{
    key: string; gross: number; net: number; sources: Partial<Record<EarningSource, number>>;
    /** The post that earned the most in it. Absent on older servers. */
    top?: { net: number; post: EarningsPost | null } | null;
  }>;
  /** Payments from people per local hour (24). Absent on older servers. */
  payHours?: number[];
  topContent: Array<{
    tokenId: number; gross: number; fees: number; holders: number; net: number; count: number;
    sources: Partial<Record<EarningSource, number>>; post: EarningsPost | null;
  }>;
  truncated: boolean;
}

export interface EarningsTx {
  id: string;
  at: string;
  source: EarningSource;
  status: "completed" | "pending";
  paidTo: "balance" | "wallet";
  gross: number;
  fee: number;
  holders: number;
  net: number;
  note: string | null;
  ref: string | null;
  chainId: number | null;
  post: EarningsPost | null;
  from: { address: string; username: string | null; displayName: string | null; avatarImageUrl: string | null } | null;
  /** Affiliate rows only: the move that earned it. Absent on older servers. */
  affiliate?: EarningsAffiliate | null;
}

export interface EarningsAffiliate {
  /** 1 = someone you invited, 2 = someone they invited. */
  tier: 1 | 2;
  /** Your share of Riftn's fee, in percent. */
  ratePct: number;
  kind: "tip" | "ppv" | "arcade" | "book" | "agent" | "other";
  /** Riftn's fee your share was cut from. */
  fee: number;
  payer: { address: string; username: string | null; displayName: string | null; avatarImageUrl: string | null };
  post: EarningsPost | null;
}

export interface EarningsTxPage {
  items: EarningsTx[];
  total: number;
  nextOffset: number | null;
  truncated: boolean;
}

export type EarningsRangeQuery = { all?: boolean; from?: string; to?: string };

function rangeParams(range: EarningsRangeQuery, timeZone: string, extra: Record<string, string | number | undefined | null> = {}) {
  const parts = [`tz=${encodeURIComponent(timeZone)}`];
  if (range.all) parts.push("range=all");
  else parts.push(`from=${range.from}`, `to=${range.to}`);
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null && v !== "") parts.push(`${k}=${encodeURIComponent(String(v))}`);
  return parts.join("&");
}

export async function getEarnings(range: EarningsRangeQuery, timeZone: string): Promise<EarningsSummary> {
  const res = await apiClient.get<{ result: EarningsSummary }>(`/earnings?${rangeParams(range, timeZone)}`, { quiet: true });
  return res.result;
}

export async function getEarningsTransactions(
  range: EarningsRangeQuery,
  timeZone: string,
  filters: { source?: EarningFilter | null; offset?: number },
): Promise<EarningsTxPage> {
  const qs = rangeParams(range, timeZone, { source: filterParam(filters.source), offset: filters.offset });
  const res = await apiClient.get<{ result: EarningsTxPage }>(`/earnings/transactions?${qs}`, { quiet: true });
  return res.result;
}

/** The statement as CSV text (same range and source filter). */
export async function getEarningsCsv(range: EarningsRangeQuery, timeZone: string, source?: EarningFilter | null): Promise<string> {
  const res = await apiClient.get<{ raw?: string } | string>(`/earnings/export?${rangeParams(range, timeZone, { source: filterParam(source) })}`, { quiet: true });
  const text = typeof res === "string" ? res : res?.raw ?? "";
  return text.replace(/^﻿/, "");
}

/** Every post that ever earned you something, best first. Null while the server has no such list. */
export async function getEarningPosts(): Promise<{ tokenId: number; net: number }[] | null> {
  try {
    const res = await apiClient.get<{ result?: { items: { tokenId: number; net: number }[] } }>("/earnings/posts", { quiet: true });
    return res.result?.items ?? null;
  } catch {
    return null;
  }
}

export interface InsightsSwing {
  kind: "up" | "down";
  metric: "earned" | "views";
  /** The local day it happened; for a dip, its last full day. */
  date: string;
  /** Against the usual day: 212 is 212% above, -38 is 38% below. */
  pct: number;
  post: EarningsPost | null;
}

export interface InsightsPerson {
  address: string;
  username: string | null;
  displayName: string | null;
  avatarImageUrl: string | null;
  tips: number;
  fractions: number;
  unlocks: number;
  reposts: number;
  comments: number;
  likes: number;
  /** Tokens they brought you in the last 30 days. */
  earned: number;
}

export interface EarningsInsights {
  timeZone: string;
  days: { works: number; people: number };
  /** Average earned and viewed per post, per kind of post. */
  works: Array<{ kind: PostKind; posts: number; earned: number; views: number }>;
  /** Views per local weekday (Monday first) and 3-hour block. */
  slots: { grid: number[][]; total: number; best: { day: number; hour: number } | null };
  alerts: { on: boolean; items: InsightsSwing[]; lastPostAt: string | null };
  people: InsightsPerson[];
}

export async function getEarningsInsights(timeZone: string): Promise<EarningsInsights> {
  const res = await apiClient.get<{ result: EarningsInsights }>(`/earnings/insights?tz=${encodeURIComponent(timeZone)}`, { quiet: true });
  return res.result;
}

export async function setEarningsAlerts(on: boolean, timeZone: string): Promise<void> {
  await apiClient.put("/earnings/alerts", { on, tz: timeZone }, { quiet: true });
}

export type SupportersRange = "7" | "30" | "all";

export interface TipPerson {
  address: string;
  username: string | null;
  displayName: string | null;
  avatarImageUrl: string | null;
}

export interface TipRow {
  id: string;
  at: string;
  /** Tokens. */
  amount: number;
  post: EarningsPost | null;
}

export interface Tipper {
  id: string;
  /** Null for somebody who tips without their name. */
  person: TipPerson | null;
  tips: number;
  amount: number;
  /** Their newest tips, at most 5. */
  recent: TipRow[];
}

export interface Supporters {
  days: number | null;
  /** Everyone who tipped, also past the end of `people`. */
  total: number;
  people: Tipper[];
  latest: Array<TipRow & { person: TipPerson | null }>;
}

export async function getSupporters(days: SupportersRange): Promise<Supporters> {
  const res = await apiClient.get<{ result: Supporters }>(`/earnings/supporters?days=${days}`, { quiet: true });
  return res.result;
}
