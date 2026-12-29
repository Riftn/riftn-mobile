import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("react-native-css-interop", () => ({ createInteropElement: require("react")["createElement"] }));

type Rows = Record<string, unknown>[];
let mockGroups: Rows = [];
let mockHour: Promise<{ data: Rows; error: null }>;
/** Every step of a Supabase query returns itself; awaiting it gives the rows. */
const mockQuery = (table: string) => {
  const query: Record<string, unknown> = {};
  for (const step of ["select", "or", "order", "range", "abortSignal", "in", "gte", "eq"]) query[step] = () => query;
  const answer = () => table === "communities" ? Promise.resolve({ data: mockGroups, error: null })
    : table === "community_chat_messages" ? mockHour : Promise.resolve({ data: [], error: null });
  query.then = (done: (value: unknown) => unknown, fail: (error: unknown) => unknown) => answer().then(done, fail);
  return query;
};
jest.mock("../../services/supabase", () => ({ supabase: { from: (table: string) => mockQuery(table) } }));
jest.mock("../../libs/supabase-wallet-client", () => ({ withWalletHeader: (query: unknown) => query }));
jest.mock("../../services/livechat.service", () => ({ getLiveChatMessages: async () => ({ messages: [], hasMore: false }) }));
jest.mock("../../libs/storage", () => ({ storage: { getString: () => undefined, set: jest.fn() } }));
jest.mock("../../hooks/useFocusedInterval", () => ({ useIsScreenFocused: () => true }));
import { useGroupDirectory } from "../../hooks/useGroupDirectory";

const hour = (id: string, times: number) => Array.from({ length: times }, () => ({ community_id: id }));
const group = (id: string) => ({ id, name: id, created_at: "2026-01-01T00:00:00Z" });
let client: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(QueryClientProvider, { client }, children);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockGroups = [group("quiet"), group("busy")];
});
afterEach(() => client.clear());

it("waits for this hour's counts, then never swaps rows until a refresh", async () => {
  let arrive: (value: { data: Rows; error: null }) => void = () => {};
  mockHour = new Promise(resolve => { arrive = resolve; });
  const { result } = renderHook(() => useGroupDirectory(true, null, "trending", ""), { wrapper });
  await waitFor(() => expect(result.current.directory.isSuccess).toBe(true));
  expect(result.current.settling).toBe(true);

  await act(async () => arrive({ data: hour("busy", 2), error: null }));
  await waitFor(() => expect(result.current.settling).toBe(false));
  const ids = () => result.current.groups.map(row => row.id);
  expect(ids()).toEqual(["busy", "quiet"]);

  mockHour = Promise.resolve({ data: hour("quiet", 5), error: null });
  await act(async () => { await client.refetchQueries({ queryKey: ["group-hourly-messages"] }); });
  expect(ids()).toEqual(["busy", "quiet"]);

  await act(async () => { await result.current.refresh(); });
  await waitFor(() => expect(ids()).toEqual(["quiet", "busy"]));
});

it("shows the list anyway when the counts are slow", async () => {
  mockHour = new Promise(() => {});
  const { result } = renderHook(() => useGroupDirectory(true, null, "trending", ""), { wrapper });
  await waitFor(() => expect(result.current.settling).toBe(true));
  await waitFor(() => expect(result.current.settling).toBe(false), { timeout: 4000 });
  expect(result.current.groups).toHaveLength(2);
});
