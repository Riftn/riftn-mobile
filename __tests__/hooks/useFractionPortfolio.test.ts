/**
 * A failed portfolio lookup must fail, not succeed empty.
 * =======================================================
 * The Supabase client returns errors instead of throwing them, and every
 * balance read swallows its own failure to null. Together that made a dead
 * backend or a rate-limited RPC finish as a successful empty list: the
 * Portfolio tab said "You don't hold any fractions yet" to a holder, and the
 * empty result replaced their cached holdings.
 *
 * Pinned here: both position sources down, or every balance read down, rejects
 * the query. One source or one read failing still returns what is known.
 */

const mockViewer = "0x" + "a".repeat(40);
const mockCollected = jest.fn();
const mockEditions = jest.fn();
const mockDeletedPosts = jest.fn();
jest.mock("../../services/nft-market.service", () => ({
  nftMarket: { collected: (...args: any[]) => mockCollected(...args) },
}));
jest.mock("../../services/collect.service", () => ({
  collect: { editions: (...args: any[]) => mockEditions(...args), deletedPosts: () => mockDeletedPosts() },
}));

const mockNotifications = jest.fn();
const mockBalanceOf = jest.fn();
const mockTables: Record<string, { data: any[] | null; error: any }> = {};

jest.mock("@tanstack/react-query", () => ({
  // Hand back the options so the test can run the queryFn directly.
  useQuery: (options: any) => options,
}));

jest.mock("ethers", () => ({
  ethers: {
    Contract: jest.fn().mockImplementation(() => ({ balanceOf: (...args: any[]) => mockBalanceOf(...args) })),
  },
}));

jest.mock("../../services/supabase", () => ({
  supabase: {
    from: (table: string) => {
      let source = table === "fraction_trades" ? "trades" : "listings";
      const builder: any = {
        select: () => builder,
        or: () => builder,
        ilike: () => {
          source = "ownListings";
          return builder;
        },
        order: () => builder,
        range: (start: number, end: number) => {
          const result = mockTables[source];
          return Promise.resolve({ ...result, data: result.data?.slice(start, end + 1) ?? null });
        },
        limit: (size: number) => builder.range(0, size - 1),
      };
      return builder;
    },
  },
}));

const mockBinder = jest.fn();
jest.mock("../../services/cards.service", () => ({ cardsApi: { binder: (...args: any[]) => mockBinder(...args) } }));

jest.mock("../../services/ethers.service", () => ({
  ethersService: { getProvider: () => ({}) },
}));

jest.mock("../../services/user.service", () => ({
  getNotifications: (...args: any[]) => mockNotifications(...args),
  getMyPosts: jest.fn(() => Promise.resolve({ result: [] })),
}));

const mockTheirPosts: { result: any[] } = { result: [] };
jest.mock("../../services/nft.service", () => ({
  getNFTs: jest.fn(() => Promise.resolve(mockTheirPosts)),
}));

jest.mock("../../libs/misc", () => ({ buildImageUrl: () => null, buildFeedImageUrls: () => [] }));

jest.mock("../../config/env", () => ({ __esModule: true, default: { API_URL: "https://api.dehub.io/api" } }));

jest.mock("../../config/web3.constants", () => ({
  STREAM_COLLECTION_CONTRACT_ADDRESSES: { 8453: "0xcollection" },
}));

jest.mock("../../hooks/useFractionMarket", () => ({
  DEFAULT_FRACTION_CHAIN: 8453,
  TOTAL_FRACTIONS: 1000,
  // Someone else's wallet, so the /myPosts half stays out of these cases.
  useFractionWallet: () => mockViewer,
}));

import { livePositions, useFractionPortfolio, wholeDeletedPositions } from "../../hooks/useFractionPortfolio";

const HOLDER = "0xholder";
const ok = (rows: any[]) => ({ data: rows, error: null });
const failed = () => ({ data: null, error: new Error("network") });
const row = (tokenId: number) => ({ token_id: tokenId, chain_id: 8453 });
const bn = (n: number) => ({ toNumber: () => n });

function queryOptions(address = HOLDER, refreshOnMount = false, includeWallet = false) {
  // The mocked query hook exposes its options so the query function can run in isolation.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useFractionPortfolio(address, { refreshOnMount, includeWallet }) as any;
}

function runQuery(address = HOLDER) {
  return queryOptions(address).queryFn();
}

const mockFetch = jest.fn();
(global as any).fetch = mockFetch;

beforeEach(() => {
  mockCollected.mockReset();
  mockEditions.mockReset().mockResolvedValue({ items: {} });
  mockDeletedPosts.mockReset().mockResolvedValue({ items: [] });
  mockBinder.mockReset().mockRejectedValue(new Error("offline"));
  mockFetch.mockReset();
  mockFetch.mockResolvedValue({ status: 200 });
  mockBalanceOf.mockReset();
  mockNotifications.mockReset().mockResolvedValue({ result: [] });
  mockTables.trades = ok([]);
  mockTables.ownListings = ok([]);
  mockTables.listings = ok([]);
  mockTheirPosts.result = [];
});

describe("useFractionPortfolio", () => {
  const asset = { chainId: 8453, contract: "0xCollection", standard: "erc1155", riftnPost: true, tokenId: "42", balance: "999" };
  const edition = { chainId: 8453, minted: true, supply: 1000, creationKind: "fraction" };

  it("finds a direct gift on a later wallet page and uses only the verified balance", async () => {
    mockCollected.mockResolvedValueOnce({ items: [], more: { 8453: "next", 1: "unrelated" } })
      .mockResolvedValueOnce({ items: [asset, asset, { ...asset, tokenId: "43" }], more: { 8453: "next" } });
    mockEditions.mockResolvedValue({ items: { 42: edition, 43: edition } });
    mockBalanceOf.mockImplementation(async (_, id) => bn(id === "42" ? 17 : 0));
    const result = await queryOptions(mockViewer, true, true).queryFn();
    expect(result).toMatchObject([{ tokenId: "42", chainId: 8453, balance: 17, isCreator: false }]);
    expect(mockCollected).toHaveBeenCalledTimes(2);
    expect(mockCollected).toHaveBeenLastCalledWith(mockViewer, 8453, "next");
    expect(mockBalanceOf).toHaveBeenCalledTimes(2);
  });

  it("names a held post from your cards in one read, without asking for the post itself", async () => {
    mockCollected.mockResolvedValue({ items: [asset], more: {} });
    mockEditions.mockResolvedValue({ items: { 42: edition } });
    mockBalanceOf.mockResolvedValue(bn(1000));
    mockBinder.mockResolvedValue({ cards: [{ tokenId: "42", chainId: 8453, title: "World Cup", postType: "video" }] });
    expect(await queryOptions(mockViewer, true, true).queryFn()).toMatchObject([{ tokenId: "42", title: "World Cup", postType: "video" }]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("offers the fractions of a deleted post only while you hold all of them", async () => {
    mockCollected.mockResolvedValue({ items: [], more: {} });
    mockDeletedPosts.mockResolvedValue({ items: [{ tokenId: 60, chainId: 8453, name: "Old one" }, { tokenId: 61, chainId: 8453 }] });
    mockBalanceOf.mockImplementation(async (_, id) => bn(id === "60" ? 1000 : 400));
    const result = await queryOptions(mockViewer, true, true).queryFn();
    expect(livePositions(result)).toEqual([]);
    expect(wholeDeletedPositions(result)).toMatchObject([{ tokenId: "60", title: "Old one", balance: 1000 }]);
  });

  it("still lists your fractions when the deleted posts can't be read", async () => {
    mockCollected.mockResolvedValue({ items: [asset], more: {} });
    mockEditions.mockResolvedValue({ items: { 42: edition } });
    mockDeletedPosts.mockRejectedValue(new Error("404"));
    mockBalanceOf.mockResolvedValue(bn(17));
    expect(await queryOptions(mockViewer, true, true).queryFn()).toHaveLength(1);
  });

  it("excludes unrelated collections, NFTs and unverified editions", async () => {
    mockCollected.mockResolvedValue({ items: [
      { ...asset, contract: "another" }, { ...asset, standard: "erc721" }, { ...asset, riftnPost: false },
      { ...asset, chainId: 1 }, { ...asset, tokenId: "bad" },
      ...["44", "45", "46", "47"].map(tokenId => ({ ...asset, tokenId })),
    ], more: {} });
    mockEditions.mockResolvedValue({ items: {
      44: { ...edition, creationKind: "nft" }, 45: { ...edition, chainId: 56 }, 46: { ...edition, minted: false },
    } });
    expect(await queryOptions(mockViewer, true, true).queryFn()).toEqual([]);
    expect(mockEditions).toHaveBeenCalledWith(["44", "45", "46", "47"]);
    expect(mockBalanceOf).not.toHaveBeenCalled();
  });

  it("checks later edition batches even when an earlier batch fails", async () => {
    const items = Array.from({ length: 101 }, (_, i) => ({ ...asset, tokenId: String(i + 1) }));
    mockCollected.mockResolvedValue({ items, more: {} });
    mockEditions.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ items: { 101: edition } });
    mockBalanceOf.mockResolvedValue(bn(12));
    expect(await queryOptions(mockViewer, true, true).queryFn()).toMatchObject([{ tokenId: "101", balance: 12 }]);
    expect(mockEditions.mock.calls[0][0]).toHaveLength(100);
    expect(mockEditions).toHaveBeenLastCalledWith(["101"]);
  });

  it("keeps known holdings when the wallet read fails", async () => {
    mockCollected.mockRejectedValue(new Error("offline"));
    mockTables.trades = ok([row(7)]);
    mockBalanceOf.mockResolvedValue(bn(16));
    expect(await queryOptions(mockViewer, true, true).queryFn()).toMatchObject([{ tokenId: "7", balance: 16 }]);
  });

  it("leaves a gifted NFT copy to your NFTs", async () => {
    mockTables.trades = ok([row(7), row(8)]);
    mockEditions.mockResolvedValue({ items: { 7: { ...edition, supply: 111, creationKind: "nft" }, 8: edition } });
    mockBalanceOf.mockResolvedValue(bn(1));
    expect(await runQuery()).toMatchObject([{ tokenId: "8" }]);
  });

  it("isolates Mine from other accounts and ignores hidden inventory", async () => {
    await queryOptions("0x" + "b".repeat(40), true, true).queryFn();
    await queryOptions(mockViewer).queryFn();
    expect(mockCollected).not.toHaveBeenCalled();
    const mine = queryOptions(mockViewer, true, true);
    expect(mine.queryKey).not.toEqual(queryOptions(mockViewer).queryKey);
    mockCollected.mockResolvedValue({ hidden: true, items: [asset], more: {} });
    expect(await mine.queryFn()).toEqual([]);
    expect(mockEditions).not.toHaveBeenCalled();
  });

  it("refreshes Mine even when the shared portfolio cache is fresh", () => {
    expect(queryOptions(mockViewer, true).refetchOnMount).toBe("always");
    expect(queryOptions().refetchOnMount).toBeUndefined();
  });

  it("keeps listed holdings past 200 when the inbox is unavailable", async () => {
    mockNotifications.mockRejectedValue(new Error("offline"));
    mockTables.ownListings = ok(Array.from({ length: 201 }, (_, i) => row(i === 200 ? 9 : 1)));
    mockBalanceOf.mockImplementation(async (_, id) => bn(id === "9" ? 50 : 0));
    expect(await runQuery(mockViewer)).toMatchObject([{ tokenId: "9", balance: 50 }]);
  });

  it("checks received gifts across pages without counting repeats or spent gifts", async () => {
    const gift = { _id: "gift", type: "fraction_gift", address: mockViewer.toUpperCase(), tokenId: 7 };
    mockNotifications.mockImplementation(async ({ page, limit }) => ({
      data: { result: page === 1
        ? Array.from({ length: limit }, (_, i) => ({ ...gift, _id: String(i), tokenId: 8 }))
        : [gift, gift, { ...gift, tokenId: 9, address: "0xother" }, { ...gift, type: "like", tokenId: 10 }] },
    }));
    mockBalanceOf.mockImplementation(async (_, id) => bn(id === "8" ? 0 : 25));
    expect(await runQuery(mockViewer)).toMatchObject([{ tokenId: "7", balance: 25, isCreator: false }]);
    expect(mockBalanceOf).toHaveBeenCalledTimes(2);
  });

  it("checks trades past 200 without reading the viewer's gifts on another profile", async () => {
    mockTables.trades = ok(Array.from({ length: 201 }, (_, i) => row(i === 200 ? 9 : 1)));
    mockBalanceOf.mockImplementation(async (_, id) => bn(id === "9" ? 50 : 0));
    expect(await runQuery()).toMatchObject([{ tokenId: "9", balance: 50 }]);
    expect(mockNotifications).not.toHaveBeenCalled();
  });

  it("rejects when both position sources fail", async () => {
    mockTables.trades = failed();
    mockTables.ownListings = failed();

    await expect(runQuery()).rejects.toBeTruthy();
    expect(mockBalanceOf).not.toHaveBeenCalled();
  });

  it("keeps going when only one position source fails", async () => {
    mockTables.trades = failed();
    mockTables.ownListings = ok([row(7)]);
    mockBalanceOf.mockResolvedValue(bn(250));

    const positions = await runQuery();
    expect(positions).toHaveLength(1);
    expect(positions[0]).toMatchObject({ tokenId: "7", balance: 250, percentage: 25 });
  });

  it("rejects when every balance read fails", async () => {
    mockTables.trades = ok([row(1), row(2)]);
    mockBalanceOf.mockRejectedValue(new Error("429"));

    await expect(runQuery()).rejects.toThrow("Fraction balance reads failed");
  });

  it("skips a single failed read instead of blanking the list", async () => {
    mockTables.trades = ok([row(1), row(2)]);
    mockBalanceOf.mockImplementation((_address: string, tokenId: string) =>
      tokenId === "1" ? Promise.reject(new Error("timeout")) : Promise.resolve(bn(40)),
    );

    const positions = await runQuery();
    expect(positions.map((p: any) => p.tokenId)).toEqual(["2"]);
  });

  it("still returns an honest empty list when there is nothing to read", async () => {
    await expect(runQuery()).resolves.toEqual([]);
  });

  it("drops real zero balances without treating them as failures", async () => {
    mockTables.trades = ok([row(1), row(2)]);
    mockBalanceOf.mockResolvedValue(bn(0));

    await expect(runQuery()).resolves.toEqual([]);
  });

  it("counts the creator's own minted uploads on their profile", async () => {
    mockTheirPosts.result = [
      { tokenId: 9, chainId: 8453, status: "minted", name: "Mine" },
      { tokenId: 10, chainId: 8453, status: "signed" },
    ];
    mockBalanceOf.mockResolvedValue(bn(1000));

    const positions = await runQuery();
    expect(positions).toHaveLength(1);
    expect(positions[0]).toMatchObject({ tokenId: "9", balance: 1000, isCreator: true });
  });

  it("keeps balances and flags only confirmed missing posts", async () => {
    mockTables.trades = ok([row(1), row(2), row(3)]);
    mockBalanceOf.mockResolvedValue(bn(10));
    mockFetch.mockImplementation((url: string) =>
      url.endsWith("/1")
        ? Promise.resolve({ status: 404, json: async () => ({ error: "Post not found" }) })
        : url.endsWith("/2")
          ? Promise.reject(new Error("offline"))
          : Promise.resolve({ status: 200 }),
    );

    const positions = await runQuery();
    expect(positions.map((p: any) => p.balance)).toEqual([10, 10, 10]);
    const deleted = Object.fromEntries(positions.map((p: any) => [p.tokenId, !!p.postDeleted]));
    expect(deleted).toEqual({ "1": true, "2": false, "3": false });
  });
});
