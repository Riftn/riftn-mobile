/**
 * Deleting fractions can't be undone, so nothing may be sent unless this
 * wallet holds all 1,000 and owes none of them, and the listings go first.
 */
const mockMe = "0x" + "a".repeat(40);
const mockState = { balance: 1000 as number | null, owed: [] as { id: string }[], account: mockMe, chainId: 8453 };
const mockSteps: string[] = [];

jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({}),
  useQueryClient: () => ({ setQueriesData: () => {} }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (_key: string, o: any) => o.defaultValue.replaceAll("{{chain}}", o.chain) }),
}));
jest.mock("../../config/web3.constants", () => ({ STREAM_COLLECTION_CONTRACT_ADDRESSES: { 8453: "0xcollection" } }));
jest.mock("../../hooks/use-web3", () => ({
  useWeb3Provider: () => ({ provider: {}, account: mockState.account, chainId: mockState.chainId }),
}));
jest.mock("../../hooks/useFractionMarket", () => ({
  TOTAL_FRACTIONS: 1000,
  useFractionWallet: () => mockMe,
  invalidateFractionQueries: () => {},
}));
jest.mock("../../hooks/useFractionPortfolio", () => ({ readFractionBalance: async () => mockState.balance }));
jest.mock("../../services/collect.service", () => ({
  collect: { editions: async () => ({ items: { 77: { minted: true, chainId: 8453, supply: 1000, creationKind: "fraction" } } }) },
}));
jest.mock("../../services/nft-market.service", () => ({
  CHAIN_LABEL: { 8453: "Base" },
  burnNft: async (_signer: unknown, target: any, amount: bigint) => {
    mockSteps.push(`burn ${amount} of ${target.tokenId} from ${target.contract}`);
  },
}));
jest.mock("../../libs/supabase-wallet-client", () => ({ withWalletHeader: (q: unknown) => q }));
jest.mock("../../services/supabase", () => ({
  supabase: {
    from: () => {
      const q: any = {};
      for (const m of ["select", "eq", "limit", "ilike"]) q[m] = () => q;
      q.update = () => { mockSteps.push("unlist"); return q; };
      q.then = (done: (v: unknown) => void) => done({ data: mockState.owed, error: null });
      return q;
    },
  },
}));

import { useDeleteFractions, wholePostOf } from "../../hooks/useDeleteFractions";

const post = { tokenId: "77", chainId: 8453 };
// The hook keeps no state of its own, so it can run as a plain function here.
const run = useDeleteFractions;

beforeEach(() => {
  mockSteps.length = 0;
  Object.assign(mockState, { balance: 1000, owed: [], account: mockMe, chainId: 8453 });
});

describe("useDeleteFractions", () => {
  it("takes the listings down, then burns all 1,000", async () => {
    await run().remove(post);
    expect(mockSteps).toEqual(["unlist", "burn 1000 of 77 from 0xcollection"]);
  });

  it("burns just the ones held when a part is fine", async () => {
    mockState.balance = 40;
    await run().remove(post, true);
    expect(mockSteps).toEqual(["unlist", "burn 40 of 77 from 0xcollection"]);
    mockState.balance = 0;
    await expect(run().remove(post, true)).rejects.toMatchObject({ problem: "not-all" });
  });

  it.each([
    ["a buyer is waiting", { owed: [{ id: "x" }] }, "isn’t finished"],
    ["someone else holds some", { balance: 999 }, "no longer hold"],
    ["the balance could not be read", { balance: null }, "Try again"],
    ["another wallet would sign", { account: "0xother" }, "Connect the wallet"],
    ["the wallet is on another chain", { chainId: 56 }, "on Base"],
  ])("sends nothing when %s", async (_name, state, words) => {
    Object.assign(mockState, state);
    const { remove, explain } = run();
    const err = await remove(post).then(() => null, (e) => e);
    expect(explain(err)).toContain(words);
    expect(mockSteps).toEqual([]);
  });

  it("is only offered for a post held whole", async () => {
    expect(await wholePostOf(mockMe, "77")).toEqual(post);
    mockState.balance = 999;
    expect(await wholePostOf(mockMe, "77")).toBeNull();
  });
});
