import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const ME = "0xabc";
const mockServer: { write?: () => Promise<unknown>; invoke?: () => Promise<unknown>; vote?: () => Promise<unknown> } = {};

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../i18n/copy", () => ({ translateCopy: (key: string) => key }));
jest.mock("../../context/AuthContext", () => ({
  useUser: () => ({ walletAddress: "0xABC", username: "me" }),
  useAuthState: () => ({ isSignedIn: true }),
}));
jest.mock("../../libs/toast", () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock("../../libs/supabase-wallet-client", () => ({ withWalletHeader: () => mockServer.write!() }));
jest.mock("../../services/user.service", () => ({ getAccountSummaries: jest.fn() }));
jest.mock("../../services/ai.service", () => ({ dehubAuthHeaders: async () => ({}) }));
jest.mock("../../libs/api.client", () => ({ apiClient: {} }));
jest.mock("../../services/governance.service", () => ({ castVote: () => mockServer.vote!(), needsOwnBadge: () => false }));
jest.mock("../../libs/vote-signature", () => ({ signVote: async () => ({ signature: "0x1", signedAt: "now" }) }));
jest.mock("../../services/supabase", () => {
  const chain: any = { then: () => {} };
  for (const step of ["select", "eq", "order", "limit", "maybeSingle", "insert", "delete"]) chain[step] = () => chain;
  return { supabase: { from: () => chain, functions: { invoke: () => mockServer.invoke!() } } };
});

import { useStageReminder } from "../../hooks/useStageReminder";
import { useVoteDaoProposal } from "../../hooks/useDaoProposals";
import { useVoteOnProposal } from "../../hooks/useGovernanceDiscussion";
import { moveVote } from "../../libs/moderation";

let client: QueryClient;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

function run<T,>(hook: () => T) {
  return renderHook(hook, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }).result;
}

/** A save that stays open until the test ends it. */
function held() {
  let end!: (value: unknown) => void;
  let refuse!: (error: Error) => void;
  const promise = new Promise((resolve, reject) => { end = resolve; refuse = reject; });
  return { start: () => promise, end, refuse };
}

beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity }, mutations: { gcTime: Infinity } } }); });
afterEach(() => client.clear());

it("shows a reminder and its count before it is saved, and takes both back when saving fails", async () => {
  const save = held();
  mockServer.write = save.start;
  const FACES = ["stage-reminders", "faces", "s1"];
  client.setQueryData(["stage-reminders", "s1", ME], null);
  client.setQueryData(FACES, { faces: [], total: 1 });
  const hook = run(() => useStageReminder("s1"));
  act(() => hook.current.toggleReminder());
  await settle();
  expect(hook.current.hasReminder).toBe(true);
  expect(client.getQueryData(FACES)).toMatchObject({ faces: [{ address: ME, username: "me" }], total: 2 });
  save.end({ error: new Error("offline") });
  await settle();
  expect(hook.current.hasReminder).toBe(false);
  expect(client.getQueryData(FACES)).toEqual({ faces: [], total: 1 });
});

it("moves a DAO vote from one side to the other on the tap", async () => {
  const save = held();
  mockServer.invoke = save.start;
  const rows = [{ id: "p1", accept_dhb: 10, reject_dhb: 60 }, { id: "p2", accept_dhb: 1, reject_dhb: 1 }];
  client.setQueryData(["dao-proposal-votes", ME], { p1: -1 });
  client.setQueryData(["dao-proposal-eligibility", ME], { p1: 40 });
  client.setQueryData(["dao-proposals"], rows);
  const hook = run(() => useVoteDaoProposal());
  act(() => hook.current.mutate({ proposalId: "p1", voteType: 1 }));
  await settle();
  expect(client.getQueryData(["dao-proposals"])).toEqual([{ id: "p1", accept_dhb: 50, reject_dhb: 20 }, rows[1]]);
  expect(client.getQueryData(["dao-proposal-votes", ME])).toEqual({ p1: 1 });
  save.end({ error: new Error("offline") });
  await settle();
  expect(client.getQueryData(["dao-proposals"])).toEqual(rows);
  expect(client.getQueryData(["dao-proposal-votes", ME])).toEqual({ p1: -1 });
});

it("shows the governance side picked on the tap, and the old one again when the vote is refused", async () => {
  const save = held();
  mockServer.vote = save.start;
  const MINE = ["governance-my-vote", "g1", ME];
  client.setQueryData(MINE, -1);
  const hook = run(() => useVoteOnProposal());
  act(() => hook.current.mutate({ proposalId: "g1", voteType: 1 }));
  await settle();
  expect(client.getQueryData(MINE)).toBe(1);
  save.refuse(new Error("refused"));
  await settle();
  expect(client.getQueryData(MINE)).toBe(-1);
});

it("counts a moderation vote once, moves it, and takes it back", () => {
  const tally = { unbanWeight: 5, keepWeight: 3, unbanVoters: 2, keepVoters: 1 };
  const voted = moveVote({ tally, myVote: null }, "unban", 4);
  expect(voted).toEqual({ unbanWeight: 9, keepWeight: 3, unbanVoters: 3, keepVoters: 1 });
  expect(moveVote({ tally: voted, myVote: "unban" }, "keep", 4)).toEqual({ unbanWeight: 5, keepWeight: 7, unbanVoters: 2, keepVoters: 2 });
  expect(moveVote({ tally: voted, myVote: "unban" }, null, 4)).toEqual(tally);
});
