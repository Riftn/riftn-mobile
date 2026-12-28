import { MAX_VIDEO_SET_EXTRAS, moveExtra, postVideoSet, videoSetIds } from "../../libs/video-set";

describe("video set", () => {
  it("keeps the ids the server gave back, once each, at most three", () => {
    expect(videoSetIds(["12", 13, undefined, "x", 12, 0, -4, 14, 15])).toEqual([12, 13, 14]);
    expect(MAX_VIDEO_SET_EXTRAS).toBe(3);
  });

  it("moves an extra video one place and ignores moves off the ends", () => {
    expect(moveExtra(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    const same = ["a", "b"];
    expect(moveExtra(same, 0, -1)).toBe(same);
    expect(moveExtra(same, 1, 1)).toBe(same);
  });

  it("reads a post's set, or none", () => {
    expect(postVideoSet({ videoSet: [5, 6] })).toEqual([5, 6]);
    expect(postVideoSet({})).toEqual([]);
    expect(postVideoSet(null)).toEqual([]);
  });
});
