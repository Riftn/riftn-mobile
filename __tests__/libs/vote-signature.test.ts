const ACCOUNT = "0x00000000000000000000000000000000000000aa";
const OWNER = "0x00000000000000000000000000000000000000bb";
const mockSign = jest.fn(async (_provider: unknown, _message: string, _wallet: string) => "0xsigned");
const mockPreflight = jest.fn(async () => undefined);
const wallet = (address: string) => ({ request: async () => [address] });
const mockState: { session: any; owner: any; external: boolean } = { session: null, owner: null, external: false };

jest.mock("../../libs/follow-graph", () => ({
  personalSign: (provider: unknown, message: string, address: string) => mockSign(provider, message, address),
}));
jest.mock("../../libs/wallet-signing-preflight", () => ({ prepareWalletForQueuedMint: () => mockPreflight() }));
jest.mock("../../libs/provider.registry", () => ({
  getSigningProvider: () => mockState.session,
  getEoaSigningProvider: () => mockState.owner,
  isExternalSigner: () => mockState.external,
}));

import { signVote, voteMessage } from "../../libs/vote-signature";

const vote = { board: "governance" as const, proposalId: "ABC-1", voteType: 1 as const, wallet: ACCOUNT.toUpperCase().replace("0X", "0x") };

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockState, { session: wallet(ACCOUNT), owner: wallet(OWNER), external: false });
});

it("writes the exact words the server checks", () => {
  expect(voteMessage({ ...vote, signedAt: "2026-12-25T12:00:00.000Z" })).toBe([
    "Riftn governance vote", "", "Proposal: abc-1", "Vote: For", `Wallet: ${ACCOUNT}`,
    "Signed: 2026-12-25T12:00:00.000Z", "", "Signing is free and cannot move funds.",
  ].join("\n"));
  expect(voteMessage({ ...vote, optionIndex: 2, signedAt: "x" })).toContain("Vote: Answer 3");
  expect(voteMessage({ ...vote, voteType: 0, signedAt: "x" })).toContain("Vote: Take my vote back");
  expect(voteMessage({ ...vote, board: "dao", voteType: -1, signedAt: "x" })).toContain("Vote: Against");
});

it("unlocks the built-in wallet and signs as the account", async () => {
  const { signature, signedAt } = await signVote(vote);
  expect(mockPreflight).toHaveBeenCalledTimes(1);
  expect(mockSign).toHaveBeenCalledWith(mockState.session, voteMessage({ ...vote, signedAt }), ACCOUNT);
  expect(signature).toBe("0xsigned");
});

it("signs with the owner key when the account is that key's own address", async () => {
  await signVote({ ...vote, wallet: OWNER });
  expect(mockSign).toHaveBeenCalledWith(mockState.owner, expect.any(String), OWNER);
});

it("asks a connected wallet directly", async () => {
  mockState.external = true;
  await signVote(vote);
  expect(mockPreflight).not.toHaveBeenCalled();
  expect(mockSign).toHaveBeenCalledWith(mockState.session, expect.any(String), ACCOUNT);
});

it("does not send a vote when signing is refused or no wallet is there", async () => {
  mockSign.mockRejectedValueOnce(new Error("User rejected"));
  await expect(signVote(vote)).rejects.toThrow("User rejected");
  mockState.session = null;
  await expect(signVote(vote)).rejects.toThrow("Connect your wallet to vote.");
});
