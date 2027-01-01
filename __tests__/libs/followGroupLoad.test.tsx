import { act, renderHook, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const mockRead = jest.fn();
jest.mock("../../libs/feed-interests", () => ({
  saveAccountPrefs: jest.fn(async () => {}),
}));
jest.mock("../../services/supabase", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => null }) }) }) },
}));
jest.mock("../../libs/supabase-wallet-client", () => ({
  withWalletHeader: async () => ({ data: { preferences: await mockRead() } }),
}));

import { useFollowGroups } from "../../libs/follow-groups";

const groups = [{ id: "one", name: "Friends", members: [] }];

it("keeps local edits when an older account read finishes", async () => {
  let finish!: (value: object) => void;
  mockRead.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await AsyncStorage.setItem("riftn.followGroups.v1:edit", JSON.stringify(groups));
  const { result } = renderHook(() => useFollowGroups("edit"));
  await waitFor(() => expect(mockRead).toHaveBeenCalled());
  act(() => result.current.renameGroup("one", "New"));
  await act(async () => finish({ followGroups: groups, followGroupLooks: { one: { color: "red" } } }));
  await waitFor(() => expect(result.current.synced).toBe(true));
  expect(result.current.groups[0].name).toBe("New");
  expect(result.current.looks.one).toEqual({ color: "red" });
  expect(await AsyncStorage.getItem("riftn.followGroups.v1:edit")).toContain("New");
});

it("hides lists on logout and ignores callbacks from the previous wallet", async () => {
  mockRead.mockResolvedValue({ followGroups: groups });
  let wallet = "alice";
  const { result, rerender } = renderHook(() => useFollowGroups(wallet));
  await waitFor(() => expect(result.current.synced).toBe(true));
  const stale = result.current.renameGroup;
  wallet = "";
  rerender(undefined);
  expect(result.current.groups).toEqual([]);
  expect(result.current.ready).toBe(false);
  wallet = "bob";
  rerender(undefined);
  await waitFor(() => expect(result.current.synced).toBe(true));
  act(() => stale("one", "Wrong wallet"));
  expect(result.current.groups).toEqual(groups);
});

it("keeps a look edited during a device read without losing untouched lists", async () => {
  let finish!: (value: string) => void;
  const delayed = new Promise<string>(resolve => { finish = resolve; });
  const read = jest.spyOn(AsyncStorage, "getItem")
    .mockResolvedValueOnce(JSON.stringify(groups))
    .mockReturnValueOnce(delayed);
  mockRead.mockResolvedValue({ followGroups: groups, followGroupLooks: {} });
  try {
    const { result } = renderHook(() => useFollowGroups("device"));
    act(() => result.current.setLook("one", { color: "red" }));
    await act(async () => finish("{}"));
    await waitFor(() => expect(result.current.synced).toBe(true));
    expect(result.current.groups).toEqual(groups);
    expect(result.current.looks.one).toEqual({ color: "red" });
  } finally {
    read.mockRestore();
  }
});
