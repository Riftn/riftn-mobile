/**
 * Everything fractions brought in or cost you, as one list: shares received
 * for fractions you hold, your fraction sales, and what your own posts paid
 * to the people holding them. Web twin: riftn-web src/lib/fraction-ledger.ts.
 */
import type { EarningsTx } from "../services/earnings.service";
import type { FractionEarning } from "../services/fraction-earnings.service";

export interface LedgerRow {
  id: string;
  kind: "received" | "sold" | "paid";
  at: string;
  tokenId: string | null;
  title: string | null;
  postType: string | null;
  deleted: boolean;
  /** What moved, always positive. */
  amount: number;
  /** Taken by Riftn out of `amount`. */
  fee: number;
  /** tip, ppv or ad: what the post earned it with. Null on sales. */
  source: string | null;
  /** Received: your part of the post, in percent. */
  percent: number | null;
  /** Paid: how many people it went to. */
  people: number;
  /** Paid: what the post earned before the split. */
  from: number | null;
  /** Sold: how many fractions. */
  pieces: number | null;
  /** False while a share is still owed. */
  settled: boolean;
}

/** Tokens carry 6 decimals at most; adding shares up must not drift past that. */
const exact = (n: number) => Math.round(n * 1e6) / 1e6;

const postOf = (p: { name: string; postType: string | null; deleted: boolean } | null) => ({
  title: p?.name?.trim() || null,
  postType: p?.postType ?? null,
  deleted: p?.deleted === true,
});

export function receivedRows(items: FractionEarning[]): LedgerRow[] {
  return items.map((i) => ({
    id: `r:${i.id}`,
    kind: "received",
    at: i.createdAt,
    tokenId: String(i.tokenId),
    ...postOf(i.post),
    amount: Number(i.amount),
    fee: 0,
    source: i.source,
    percent: i.supply ? exact((i.fractions / i.supply) * 100) : null,
    people: 0,
    from: null,
    pieces: null,
    settled: i.paid,
  }));
}

/** One payment to the post is one row, however many holders it was split between. */
export function paidRows(items: FractionEarning[]): LedgerRow[] {
  const groups = new Map<string, FractionEarning[]>();
  for (const i of items) {
    const key = i.id.slice(0, i.id.lastIndexOf(":"));
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups].map(([key, shares]) => {
    const first = shares[0];
    const amount = exact(shares.reduce((sum, s) => sum + Number(s.amount), 0));
    const pieces = shares.reduce((sum, s) => sum + s.fractions, 0);
    return {
      id: `p:${key}`,
      kind: "paid",
      at: first.createdAt,
      tokenId: String(first.tokenId),
      ...postOf(first.post),
      amount,
      fee: 0,
      source: first.source,
      percent: null,
      people: shares.length,
      from: pieces ? exact((amount * first.supply) / pieces) : null,
      pieces: null,
      settled: shares.every((s) => s.paid),
    };
  });
}

export function soldRows(items: EarningsTx[]): LedgerRow[] {
  return items.map((i) => ({
    id: `s:${i.id}`,
    kind: "sold",
    at: i.at,
    tokenId: i.post ? String(i.post.tokenId) : null,
    ...postOf(i.post),
    amount: i.gross,
    fee: i.fee,
    source: null,
    percent: null,
    people: 0,
    from: null,
    pieces: Number(/^(\d+) fraction/.exec(i.note ?? "")?.[1]) || null,
    settled: i.status === "completed",
  }));
}

export interface LedgerPart {
  rows: LedgerRow[];
  /** The server has older rows of this kind. */
  more: boolean;
}

/**
 * One list, newest first. Each kind loads a page at a time, so a kind with
 * older rows still to come would leave holes further down: the list stops at
 * the newest of those points, and `next` says which kinds to read on from.
 */
export function mergeLedger(parts: LedgerPart[]): { rows: LedgerRow[]; next: number[] } {
  const time = (r: LedgerRow) => Date.parse(r.at);
  const ends = parts.map((p) => (p.more ? (p.rows.length ? Math.min(...p.rows.map(time)) : Infinity) : -Infinity));
  const cut = Math.max(...ends, -Infinity);
  return {
    rows: parts.flatMap((p) => p.rows).filter((r) => time(r) >= cut).sort((a, b) => time(b) - time(a)),
    next: ends.flatMap((end, i) => (end === cut && cut !== -Infinity ? [i] : [])),
  };
}
