import type { EarningsTx } from "../services/earnings.service";

/**
 * Where "View post" on one payment goes. A fraction sale only names its post
 * in the note ("200 fractions of #10609"). With no post left to open, a sale
 * goes to that post's fraction market instead. Web twin: lib/earning-post-link.ts.
 */
export function earningPostLink(tx: Pick<EarningsTx, "source" | "post" | "note" | "affiliate">): { kind: "post" | "sale"; tokenId: number } | null {
  const post = tx.post ?? tx.affiliate?.post ?? null;
  const sold = tx.source === "fractionSales" ? Number(/#(\d+)\s*$/.exec(tx.note ?? "")?.[1] ?? 0) : 0;
  const tokenId = post?.tokenId || sold;
  if (!tokenId) return null;
  if (!post?.deleted) return { kind: "post", tokenId };
  return tx.source === "fractionSales" ? { kind: "sale", tokenId } : null;
}
