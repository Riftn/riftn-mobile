import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"));
const mockGetFollowList = jest.fn();
jest.mock("../../services/user.service", () => ({
  getFollowList: (...args: unknown[]) => mockGetFollowList(...args),
  getNetworkCounts: jest.fn(async () => ({ friends: 1, following: 2, followers: 3 })),
}));
jest.mock("../../libs/storage", () => ({
  storage: { getString: () => undefined, contains: () => true, set: jest.fn() },
}));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(async () => null) }));

import {
  dropPerson, patchPeople, useListMembers, useNetworkPeople, warmNetworkPeople, type PeopleTab, type PeopleView,
} from "../../hooks/useNetworkPeople";

const ME = "0xme";
const viewOf = (tab: PeopleTab): PeopleView => ({ tab, sort: "recent", search: "" });
const person = (address: string) => ({ user: { address, username: address, displayName: address } });
const answer = (addresses: string[]) => ({
  result: { items: addresses.map(person), pagination: { hasMore: false, totalCount: addresses.length } },
});
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });

let client: QueryClient;
let tree: ReactTestRenderer;
const show = (node: React.ReactElement) => act(() => {
  const all = <QueryClientProvider client={client}>{node}</QueryClientProvider>;
  if (tree) tree.update(all);
  else tree = create(all);
});

/** Every state drawn, in order. */
let drawn: string[] = [];
function People({ tab }: { tab: PeopleTab }) {
  const { items, isLoading, failed } = useNetworkPeople(ME, ME, viewOf(tab), true);
  drawn.push(isLoading ? "loading" : failed ? "failed" : items.map((i) => i.user.address + (i.user.isFollowing ? "+" : "")).join());
  return null;
}
function List({ members }: { members: string[] }) {
  const { items, isLoading } = useListMembers(ME, { id: "a", members });
  drawn.push(isLoading ? "loading" : items.map((i) => i.user.address).join());
  return null;
}

beforeEach(() => {
  client = new QueryClient();
  tree = undefined as unknown as ReactTestRenderer;
  drawn = [];
  mockGetFollowList.mockReset();
  mockGetFollowList.mockImplementation(async ({ type, only }: { type: string; only?: string[] }) =>
    answer(only ?? (type === "followers" ? ["0xa", "0xb"] : ["0xc"])));
});
afterEach(() => { act(() => tree?.unmount()); client.clear(); });

describe("network tabs", () => {
  it("shows a tab seen before at once and asks nothing", async () => {
    show(<People tab="followers" />);
    await settle();
    show(<People tab="following" />);
    await settle();
    expect(mockGetFollowList).toHaveBeenCalledTimes(2);

    drawn = [];
    show(<People tab="followers" />);
    await settle();
    expect(new Set(drawn)).toEqual(new Set(["0xa,0xb"]));
    expect(mockGetFollowList).toHaveBeenCalledTimes(2);
  });

  it("has a tab ready before it is first opened", async () => {
    warmNetworkPeople(client, ME, ME, [viewOf("following")]);
    await settle();
    show(<People tab="following" />);
    expect(drawn).not.toContain("loading");
    expect(mockGetFollowList).toHaveBeenCalledTimes(1);
  });

  it("keeps the rows when a quiet refresh fails", async () => {
    show(<People tab="followers" />);
    await settle();
    mockGetFollowList.mockRejectedValue(new Error("offline"));
    drawn = [];
    await act(async () => { await client.invalidateQueries(); });
    await settle();
    expect(mockGetFollowList).toHaveBeenCalledTimes(2);
    show(<People tab="followers" />);
    expect(new Set(drawn)).toEqual(new Set(["0xa,0xb"]));
  });

  it("says so when the first load fails", async () => {
    mockGetFollowList.mockRejectedValue(new Error("offline"));
    show(<People tab="followers" />);
    await settle();
    expect(drawn.at(-1)).toBe("failed");
  });

  it("changes a follow in place, and puts a removed person back", async () => {
    show(<People tab="followers" />);
    await settle();
    await act(async () => { patchPeople(client, ME, { "0xb": { isFollowing: true } }); });
    await settle();
    expect(drawn.at(-1)).toBe("0xa,0xb+");

    let putBack = () => {};
    await act(async () => { putBack = dropPerson(client, ME, ME, "0xA", ["followers"]); });
    await settle();
    expect(drawn.at(-1)).toBe("0xb+");
    await act(async () => { putBack(); });
    await settle();
    expect(drawn.at(-1)).toBe("0xa,0xb+");
  });

  it("never empties an open list when someone joins or leaves it", async () => {
    show(<List members={["0xa", "0xb"]} />);
    await settle();
    drawn = [];
    show(<List members={["0xa"]} />);
    await settle();
    expect(mockGetFollowList).toHaveBeenCalledTimes(1);
    show(<List members={["0xa", "0xc"]} />);
    await settle();
    expect(drawn).not.toContain("loading");
    expect(drawn.at(-1)).toBe("0xa,0xc");
  });
});
