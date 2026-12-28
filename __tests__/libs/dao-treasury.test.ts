import { DAO_TREASURY_ADDRESS, fetchDaoTreasury, IN_APP_CHAIN_ID } from "../../libs/dao-treasury";

const mockContributions = jest.fn();
jest.mock("../../services/app-tokens.service", () => ({ getDaoTokenContributions: () => mockContributions() }));

const ANNA = "0x1111111111111111111111111111111111111111";
const BEN = "0x2222222222222222222222222222222222222222";
const topic = (a: string) => `0x${"0".repeat(24)}${a.slice(2).toLowerCase()}`;
const wei = (n: number) => `0x${(BigInt(n) * BigInt(10) ** BigInt(18)).toString(16)}`;

describe("DAO treasury", () => {
  const realFetch = global.fetch;
  beforeEach(() => {
    // On chain: 3,000 held on Base, all of it sent by Anna.
    global.fetch = jest.fn(async (url: string, init: { body: string }) => {
      if (url.includes("get-rpc-endpoints")) return { ok: true, json: async () => ({ base: "https://rpc.base", bsc: "https://rpc.bnb" }) };
      const { method } = JSON.parse(init.body);
      const base = url === "https://rpc.base";
      const result = method === "eth_call" ? wei(base ? 3000 : 0)
        : method === "eth_getLogs" && base
          ? [{ transactionHash: "0xt", blockNumber: "0x1", blockTimestamp: "0x64", topics: ["0x", topic(ANNA), topic(DAO_TREASURY_ADDRESS)], data: wei(3000) }]
          : method === "eth_getTransactionReceipt" ? null : [];
      return { ok: true, json: async () => ({ result }) };
    }) as any;
    mockContributions.mockResolvedValue({
      balance: "1000",
      contributors: [
        { address: BEN, amount: "750", count: 3, lastAt: "2026-12-28T00:00:00Z" },
        { address: ANNA, amount: "250", count: 1, lastAt: "2026-12-28T01:00:00Z" },
      ],
      recent: [{ id: "r1", from: ANNA, amount: "250", at: "2026-12-28T01:00:00Z" }],
    });
  });
  afterAll(() => { global.fetch = realFetch; });

  it("adds contributions in Tokens to the ones made on chain", async () => {
    const dao = await fetchDaoTreasury();
    expect(dao).toMatchObject({ totalBalance: 4000, totalContributed: 4000, partial: false });
    expect(dao.contributors.map((c) => [c.address, c.amount, c.share, c.txCount])).toEqual([
      [ANNA, 3250, 0.8125, 2], [BEN, 750, 0.1875, 3],
    ]);
    expect(dao.recent.map((r) => [r.chainId, r.amount])).toEqual([[IN_APP_CHAIN_ID, 250], [8453, 3000]]);
  });

  it("says the list is incomplete when the ones in Tokens could not be read", async () => {
    mockContributions.mockRejectedValue(new Error("offline"));
    expect(await fetchDaoTreasury()).toMatchObject({ totalBalance: 3000, partial: true });
  });

  it("asks again when the full history fails once, and says so when only the latest part could be read", async () => {
    const answer = global.fetch;
    let busy = 1;
    global.fetch = (async (url: string, init: { body: string }) => {
      const { method, params } = JSON.parse(init?.body ?? "{}");
      if (method === "eth_getLogs" && params[0].fromBlock === "0x0" && busy-- > 0) return { ok: false, status: 429 };
      if (method === "eth_blockNumber") return { ok: true, json: async () => ({ result: "0x1000000" }) };
      return answer(url as never, init as never);
    }) as never;
    expect(await fetchDaoTreasury()).toMatchObject({ totalContributed: 4000, partial: false });
    busy = 99;
    expect(await fetchDaoTreasury()).toMatchObject({ partial: true });
  });
});
