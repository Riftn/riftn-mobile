import { shortsGoOn } from "../../libs/shorts-go-on";

it("carries on after a list that runs out early", () => {
  expect(shortsGoOn({ sortBy: "random" }, false)).toBe(true);
  expect(shortsGoOn({ sortBy: "createdAt", category: "music" }, false)).toBe(true);
  expect(shortsGoOn({ profileFeed: {} }, false)).toBe(true);
});

it("ends where the list is the point, or already holds every Short", () => {
  expect(shortsGoOn({ sortBy: "createdAt" }, false)).toBe(false);
  expect(shortsGoOn({ sortBy: "random", followingOnly: true }, false)).toBe(false);
  expect(shortsGoOn({ playlist: true }, false)).toBe(false);
  expect(shortsGoOn({ sortBy: "random" }, true)).toBe(false);
});
