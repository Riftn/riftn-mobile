import { markActivityViewed, useViewedActivity } from "../../libs/activity-viewed";
import { activityItem, viewedKey } from "../../components/Stories/activity-play";
import { act, renderHook } from "@testing-library/react-native";

it("remembers every kind by the key its tile uses", () => {
  const author = { address: "0xa", username: null, displayName: "Otto", avatarImageUrl: null };
  const mint = activityItem(author, "mint:7", null, null, { kind: "mint", hideIds: ["mint:7"], main: { label: "Collect", icon: "go", run() {} } });
  const { result } = renderHook(() => useViewedActivity());
  expect(result.current.has("mint:7")).toBe(false);
  act(() => markActivityViewed([viewedKey(mint), viewedKey({ ...mint, id: "s1", activity: undefined })]));
  expect([...result.current]).toEqual(["mint:7", "story:s1"]);
  // A new mint is a new key, so it has its ring.
  expect(result.current.has("mint:8")).toBe(false);
});
