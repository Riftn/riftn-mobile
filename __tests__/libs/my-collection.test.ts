import { collectionView } from "../../libs/collection-view";
import { chainPicked, newestFirst, onChains } from "../../libs/market/on-chains";
import { orderNet, soldOrders } from "../../libs/market/nft-sales";
import type { MarketOrder } from "../../services/nft-market.service";

const view = (q: string) => collectionView(Object.fromEntries(new URLSearchParams(q)));

describe("My collection links", () => {
  it("opens NFTs you own by default", () => expect(view("tab=mine")).toEqual({ kind: "nfts", part: "owned" }));
  it("opens the asked kind and part", () => {
    expect(view("tab=mine&kind=fractions")).toEqual({ kind: "fractions", part: "owned" });
    expect(view("tab=mine&kind=nfts&sub=earnings")).toEqual({ kind: "nfts", part: "earnings" });
  });
  it("keeps links from before the split", () => {
    expect(view("tab=portfolio")).toEqual({ kind: "fractions", part: "owned" });
    expect(view("tab=mine&sub=selling")).toEqual({ kind: "fractions", part: "selling" });
    expect(view("tab=mine&sub=auctions")).toEqual({ kind: "nfts", part: "selling" });
  });
});

describe("picking several chains", () => {
  it("asks once for every chain, or once per picked chain", async () => {
    const read = jest.fn(async (c?: number) => c);
    expect(await onChains([], read)).toEqual([undefined]);
    expect(await onChains([56, 1], read)).toEqual([56, 1]);
    expect(read).toHaveBeenCalledTimes(3);
  });
  it("treats no pick as every chain", () => {
    expect([chainPicked([], 1), chainPicked([56], 1), chainPicked([56, 1], 1)]).toEqual([true, false, true]);
  });
  it("puts the answers in one order", () => {
    expect(newestFirst([{ createdAt: "2026-12-01" }, { createdAt: "2026-12-03" }, { createdAt: "2026-12-02" }]).map((r) => r.createdAt.slice(-1))).toEqual(["3", "2", "1"]);
  });
});

describe("NFT sales", () => {
  const o = (id: string, over: Partial<MarketOrder>) => ({ orderHash: id, chainId: 1, currency: "0x0", currencySymbol: "ETH", currencyDecimals: 18, price: "100", fee: "2", royalty: "5", createdAt: "2026-12-01", filledAt: "2026-12-02", ...over }) as MarketOrder;
  it("takes fee and royalty off, and never mixes coins or counts a sale twice", () => {
    expect(orderNet(o("a", {}))).toBe(93n);
    const { rows, totals } = soldOrders([o("a", {}), o("b", { filledAt: "2026-12-05" }), o("a", {}), o("c", { chainId: 56, currencySymbol: "BNB", royalty: "0" })]);
    expect(rows.map((r) => r.orderHash)).toEqual(["b", "a", "c"]);
    expect(totals.map((t) => [t.currencySymbol, t.net, t.sales])).toEqual([["ETH", 186n, 2], ["BNB", 98n, 1]]);
  });
});
