import { act, renderHook, waitFor } from "@testing-library/react-native";

const mockSaved = jest.fn((_wallet: string, _patch: Record<string, unknown>) => Promise.resolve());
jest.mock("../../libs/feed-interests", () => ({ saveAccountPrefs: (wallet: string, patch: Record<string, unknown>) => mockSaved(wallet, patch) }));
const LISTS = [
  { id: "a", name: "Family", members: ["0x1", "0x2"] },
  { id: "b", name: "Crew", members: ["0x2", "0x3"] },
];

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFollowGroups } from "../../libs/follow-groups";

let wallet = 0;
async function lists() {
  wallet += 1;
  // No connection: the lists come from the phone's own copy.
  await AsyncStorage.setItem(`riftn.followGroups.v1:0xabc${wallet}`, JSON.stringify(LISTS));
  await AsyncStorage.setItem(`riftn.followGroupLooks.v1:0xabc${wallet}`, JSON.stringify({ b: { color: "red" } }));
  const hook = renderHook(() => useFollowGroups(`0xabc${wallet}`));
  await waitFor(() => expect(hook.result.current.groups).toHaveLength(2));
  mockSaved.mockClear();
  return hook;
}

describe("managing lists", () => {
  it("merges with each person once, and takes the others away with their look when asked", async () => {
    const { result } = await lists();
    act(() => result.current.mergeGroups("a", ["b"], false));
    expect(result.current.groups[0].members).toEqual(["0x1", "0x2", "0x3"]);
    expect(result.current.groups).toHaveLength(2);
    act(() => result.current.mergeGroups("a", ["b"], true));
    expect(result.current.groups.map((g) => g.id)).toEqual(["a"]);
    expect(result.current.looks).toEqual({});
  });

  it("duplicates a list with its look and saves both together", async () => {
    const { result } = await lists();
    act(() => { result.current.duplicateGroup("b", "Crew copy"); });
    const copy = result.current.groups[2];
    expect(copy).toMatchObject({ name: "Crew copy", members: ["0x2", "0x3"] });
    expect(result.current.looks[copy.id]).toEqual({ color: "red" });
    expect(Object.keys(mockSaved.mock.calls[0][1]).sort()).toEqual(["followGroupLooks", "followGroups"]);
  });

  it("saves a new look without touching the lists", async () => {
    const { result } = await lists();
    act(() => result.current.setLook("a", { icon: "star" }));
    expect(mockSaved.mock.calls[0][1]).toEqual({ followGroupLooks: { a: { icon: "star" }, b: { color: "red" } } });
    act(() => result.current.setLook("a", { icon: undefined }));
    expect(result.current.looks).toEqual({ b: { color: "red" } });
  });
});
