jest.mock("../../libs/dao-treasury", () => ({
  rpcUrlFor: jest.fn(async () => "https://rpc.example"),
  rpc: jest.fn(),
}));
jest.mock("../../config/web3.constants", () => ({ STREAM_COLLECTION_CONTRACT_ADDRESSES: { 8453: "0xcontract" } }));

import { rpc } from "../../libs/dao-treasury";
import { fractionOwnership } from "../../libs/fractionOwnership";
import { getTokenHolders } from "../../libs/token-holders";

const word = (n: bigint | number) => BigInt(n).toString(16).padStart(64, "0");
const topic = (addr: string) => `0x${addr.replace(/^0x/, "").padStart(64, "0")}`;
const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const C = "0x" + "c".repeat(40);

describe("getTokenHolders", () => {
  it("drops the original owner after two claims exhaust the supply", async () => {
    (rpc as jest.Mock).mockImplementation(async (_url: string, method: string, params: any[]) => {
      if (method === "eth_blockNumber") return "0x2";
      if (method === "eth_getLogs") {
        return [
          { topics: ["0x", topic(A), topic(A), topic(B)], data: `0x${word(42)}${word(600)}` },
          { topics: ["0x", topic(A), topic(A), topic(C)], data: `0x${word(42)}${word(400)}` },
        ];
      }
      const data: string = params[0].data;
      // An unpinned read can still see the owner's balance after only the first claim.
      if (data.includes(A.slice(2))) return `0x${word(params[1] === "0x2" ? 0 : 400)}`;
      return `0x${word(data.includes(B.slice(2)) ? 600 : 400)}`;
    });
    expect(await getTokenHolders(42, 8453, [A])).toEqual([
      { address: B, balance: 600, percentage: 60 },
      { address: C, balance: 400, percentage: 40 },
    ]);
    expect(rpc).toHaveBeenCalledWith(expect.anything(), "eth_getLogs", [expect.objectContaining({ toBlock: "0x2" })]);
  });

  it("reads holders of this token from transfers and ranks by balance", async () => {
    (rpc as jest.Mock).mockImplementation(async (_url: string, method: string, params: any[]) => {
      if (method === "eth_blockNumber") return "0x100000";
      if (method === "eth_getLogs") {
        return [
          { topics: ["0x", topic(A), topic("0x0"), topic(A)], data: `0x${word(42)}${word(1000)}` },
          { topics: ["0x", topic(A), topic(A), topic(B)], data: `0x${word(42)}${word(300)}` },
          { topics: ["0x", topic(A), topic(A), topic(C)], data: `0x${word(7)}${word(5)}` },
        ];
      }
      const data: string = params[0].data;
      if (data.includes("a".repeat(40))) return `0x${word(700)}`;
      if (data.includes("b".repeat(40))) return `0x${word(300)}`;
      return `0x${word(0)}`;
    });
    const holders = await getTokenHolders(42);
    expect(holders).toEqual([
      { address: A, balance: 700, percentage: 70 },
      { address: B, balance: 300, percentage: 30 },
    ]);
  });

  it("keeps creator and market traders the transfer scan no longer reaches", async () => {
    (rpc as jest.Mock).mockImplementation(async (_url: string, method: string, params: any[]) => {
      if (method === "eth_blockNumber") return "0x100000";
      if (method === "eth_getLogs") throw new Error("exceed maximum block range");
      const data: string = params[0].data;
      if (data.includes("b".repeat(40))) return `0x${word(100)}`;
      return `0x${word(0)}`;
    });
    const holders = await getTokenHolders(42, 8453, [A, B, null]);
    expect(holders).toEqual([{ address: B, balance: 100, percentage: 10 }]);
  });
});

describe("batch sends", () => {
  it("counts receivers of one-item batch transfers", async () => {
    const BATCH = "0x4a39dc06d4c0dbc64b70af90fd698a233a518aa5d07e595d983b8c0526c8f7fb";
    (rpc as jest.Mock).mockImplementation(async (_url: string, method: string, params: any[]) => {
      if (method === "eth_blockNumber") return "0x100000";
      if (method === "eth_getLogs") {
        return [
          {
            topics: [BATCH, topic(A), topic(A), topic(B)],
            data: `0x${word(64)}${word(128)}${word(1)}${word(42)}${word(1)}${word(300)}`,
          },
        ];
      }
      const data: string = params[0].data;
      if (data.includes("b".repeat(40))) return `0x${word(300)}`;
      return `0x${word(0)}`;
    });
    expect(await getTokenHolders(42)).toEqual([{ address: B, balance: 300, percentage: 30 }]);
  });
});

const ownership = (supply: number, ...balances: number[]) =>
  fractionOwnership(balances.map((balance, i) => ({ address: String(i), balance, percentage: 99 })), supply);

describe("fractionOwnership", () => {
  it("uses the unavailable state when balances exceed supply", () => {
    expect(ownership(1000, 700, 400)).toEqual({ holders: [], coverage: 0 });
    expect(ownership(10, 11).holders).toEqual([]);
  });

  it("keeps partial balances and uses the edition supply for each share", () => {
    expect(ownership(10, 6, 1)).toEqual({
      holders: [
        { address: "0", balance: 6, percentage: 60 },
        { address: "1", balance: 1, percentage: 10 },
      ],
      coverage: 70,
    });
  });

  it("keeps rounded shares within the total", () => {
    expect(ownership(1000, 505, 495).holders.map(h => h.percentage)).toEqual([50.5, 49.5]);
    expect(ownership(6, 1, 1, 1, 1, 1, 1).holders.reduce((sum, h) => sum + h.percentage, 0)).toBeCloseTo(100);
  });
});
