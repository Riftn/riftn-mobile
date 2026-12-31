import React from "react";
import { act, create } from "react-test-renderer";
import { canMint, markForMint, useConverterMint, wantsMint } from "../../hooks/useConverterMint";

jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: async () => null, setItem: async () => undefined }));
const mockFee = jest.fn();
const mockStorage = jest.fn();
const mockMint = jest.fn();
let mockMethod = "local";
jest.mock("../../services/nft.service", () => ({
  getMintFee: () => mockFee(),
  getMintStorage: () => mockStorage(),
  getNFT: async () => ({ result: { postType: "video" } }),
}));
jest.mock("../../services/post-quota.service", () => ({ getPostQuota: async () => ({ mintsPerDay: 3, homeMintsRemaining: 2 }) }));
jest.mock("../../libs/auth.utils", () => ({ getAuthMethod: async () => ({ method: mockMethod }) }));
jest.mock("../../libs/defaultChain", () => ({ getDefaultChainId: () => 8453 }));
jest.mock("../../hooks/useMintStorage", () => ({ paysMintStorage: (type: string) => type === "video" }));
jest.mock("../../hooks/useMintExistingPost", () => ({ useMintExistingPost: () => ({ mint: mockMint, isMinting: false }) }));

const done = (jobId: number) => ({ jobId, state: "completed", result: { createdTokenId: `90${jobId}` } }) as any;
let seen: ReturnType<typeof useConverterMint>;
function Probe({ jobs, paused }: { jobs: any[]; paused?: boolean }) {
  seen = useConverterMint(jobs, paused);
  return null;
}

beforeEach(() => {
  mockMethod = "local";
  mockMint.mockReset().mockResolvedValue(true);
  mockFee.mockReset().mockResolvedValue({ chargeable: false, amount: 0 });
  mockStorage.mockReset().mockResolvedValue({ chargeable: false, tokens: 0 });
});

it("mints free imports without asking, only those switched on, and not under another sheet", async () => {
  await markForMint([1, 3]);
  const jobs = [done(1), done(2), done(3)];
  let view: any;
  await act(async () => { view = create(<Probe jobs={jobs} paused />); });
  expect(mockMint).not.toHaveBeenCalled();
  await act(async () => { view.update(<Probe jobs={jobs} />); });
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  expect(mockMint.mock.calls.map((call) => call[0])).toEqual([901, 903]);
  expect(wantsMint(1)).toBe(false);
  await act(async () => { view.unmount(); });
});

it.each([
  ["storage costs tokens", () => mockStorage.mockResolvedValue({ chargeable: true, tokens: 3 })],
  ["the price can't be read", () => mockFee.mockResolvedValue(null)],
  ["the own wallet pays", () => { mockMethod = "external"; }],
])("asks first when %s", async (_, set) => {
  set();
  await markForMint([4]);
  const jobs = [done(4)];
  let view: any;
  await act(async () => { view = create(<Probe jobs={jobs} />); });
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  expect(seen.ask).toEqual({ tokenId: 904, postType: "video" });
  expect(mockMint).not.toHaveBeenCalled();
  await act(async () => { view.unmount(); });
});

it("offers Mint only while there is something to mint", async () => {
  expect([canMint(done(70)), canMint({ ...done(71), postStatus: "minted" }), canMint({ ...done(72), postStatus: "checking" })]).toEqual([true, false, false]);
  // Its Mint switch is on: that mint is on its way.
  await markForMint([73]);
  expect(canMint(done(73))).toBe(false);
  const jobs = [done(73)];
  let view: any;
  await act(async () => { view = create(<Probe jobs={jobs} />); });
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  expect(mockMint).toHaveBeenCalledTimes(1);
  expect(canMint(done(73))).toBe(false);
  // One that failed can be tried again.
  mockMint.mockResolvedValue(false);
  await act(async () => { await seen.mint(9070, 8453); });
  expect(canMint(done(70))).toBe(true);
  await act(async () => { view.unmount(); });
});
