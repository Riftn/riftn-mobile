import { act, renderHook, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const groups = [{ id: "one", name: "Original", members: [] }];
const mockRead = jest.fn(async () => ({ data: { preferences: { followGroups: groups } } }));
const mockSave = jest.fn();
jest.mock("../../libs/feed-interests", () => ({ saveAccountPrefs: () => mockSave() }));
jest.mock("../../services/supabase", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => null }) }) }) },
}));
jest.mock("../../libs/supabase-wallet-client", () => ({ withWalletHeader: () => mockRead() }));

import { useFollowGroups } from "../../libs/follow-groups";

it("keeps the newest pending edit when another picker mounts", async () => {
  let first!: () => void;
  let last!: () => void;
  mockSave.mockReturnValueOnce(new Promise<void>(resolve => { first = resolve; }))
    .mockReturnValueOnce(new Promise<void>(resolve => { last = resolve; }));
  const { result } = renderHook(() => useFollowGroups("Alice"));
  await waitFor(() => expect(result.current.synced).toBe(true));
  act(() => {
    result.current.renameGroup("one", "First");
    result.current.renameGroup("one", "Latest");
  });
  await act(async () => first());
  const picker = renderHook(() => useFollowGroups("alice"));
  await act(async () => {});
  expect(picker.result.current.groups[0].name).toBe("Latest");
  expect(await AsyncStorage.getItem("riftn.followGroups.v1:alice")).toContain("Latest");
  await act(async () => last());
  mockRead.mockClear();
  renderHook(() => useFollowGroups("alice"));
  await waitFor(() => expect(mockRead).toHaveBeenCalled());
});
