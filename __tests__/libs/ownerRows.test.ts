import type { FractionHistoryNode } from "../../services/fraction-history.service";
import { ownerRows } from "../../libs/owner-rows";

const node = (address: string, balance: number, at?: string): FractionHistoryNode => ({
  address, balance, parent: at ? "0xc" : null, received: [], username: address, displayName: null, avatar: null,
  via: at ? { from: "0xc", to: address, quantity: 1, at, kind: "gift" } : null,
});

describe("ownerRows", () => {
  it("puts the biggest owner first and keeps people who hold none apart", () => {
    const rows = ownerRows({ supply: 1000, balancesKnown: true, nodes: [node("0xc", 0), node("0xa", 100, "2026-12-01"), node("0xb", 900, "2026-12-02"), node("0xd", 0, "2026-12-03")] });
    expect(rows?.now.map((r) => [r.address, r.percent])).toEqual([["0xb", 90], ["0xa", 10]]);
    expect(rows?.past.map((r) => r.address)).toEqual(["0xd", "0xc"]);
  });

  it("says nothing when the chain could not be read", () => {
    expect(ownerRows({ supply: 1000, balancesKnown: false, nodes: [node("0xc", 0)] })).toBeNull();
    expect(ownerRows(undefined)).toBeNull();
  });
});
