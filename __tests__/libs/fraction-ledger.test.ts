import { mergeLedger, paidRows, receivedRows, soldRows } from "../../libs/fraction-ledger";
import type { FractionEarning } from "../../services/fraction-earnings.service";
import type { EarningsTx } from "../../services/earnings.service";

const share = (id: string, over: Partial<FractionEarning> = {}): FractionEarning => ({
  id, tokenId: 7, source: "tip", amount: "10", fractions: 100, supply: 1000, paid: true,
  createdAt: "2026-12-20T10:00:00Z", post: { name: "Lake", postType: "video", deleted: false },
  counterparty: { address: "0x1", username: null, displayName: null, avatarImageUrl: null }, ...over,
});

describe("fraction ledger", () => {
  it("shows your part of the post on what you received", () => {
    expect(receivedRows([share("a:0x9", { fractions: 200, amount: "50" })])[0]).toMatchObject({ kind: "received", percent: 20, amount: 50, fee: 0, title: "Lake" });
  });

  it("folds one payment to several holders into one row and works out what the post earned", () => {
    const rows = paidRows([share("a:0x1", { amount: "100.1", fractions: 250 }), share("a:0x2", { amount: "40.04", fractions: 100, paid: false }), share("b:0x1")]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ people: 2, amount: 140.14, from: 400.4, settled: false });
  });

  it("reads the fraction count and fee of a sale", () => {
    const tx = { id: "t", at: "2026-12-19T00:00:00Z", source: "fractionSales", status: "completed", gross: 1000, fee: 50, note: "200 fractions of #7", post: null } as unknown as EarningsTx;
    expect(soldRows([tx])[0]).toMatchObject({ kind: "sold", pieces: 200, amount: 1000, fee: 50, tokenId: null });
  });

  it("never shows rows below a kind that still has older ones to load", () => {
    const at = (day: number) => receivedRows([share(`x${day}:0`, { createdAt: `2026-12-${day}T00:00:00Z` })])[0];
    const out = mergeLedger([{ rows: [at(20), at(18)], more: true }, { rows: [at(19), at(10)], more: false }, { rows: [at(12)], more: true }]);
    expect(out.rows.map((r) => r.at.slice(8, 10))).toEqual(["20", "19", "18"]);
    expect(out.next).toEqual([0]);
    expect(mergeLedger([{ rows: [at(10)], more: false }]).next).toEqual([]);
  });
});
