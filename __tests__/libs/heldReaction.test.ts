import { heldReaction, settledReaction } from "../../libs/reactions";

describe("heldReaction", () => {
  it("prefers the stored reaction", () => {
    expect(heldReaction("hot", true, false)).toBe("hot");
  });
  it("treats an old boolean-only like as held, so the next tap takes it off", () => {
    expect(heldReaction(null, true, false)).toBe("like");
    expect(heldReaction(undefined, false, true)).toBe("dislike");
  });
  it("is empty when nothing is held", () => {
    expect(heldReaction(null, false, false)).toBeNull();
  });
});

describe("settledReaction", () => {
  it("reads /react's currentReaction", () => {
    expect(settledReaction({ result: true, currentReaction: "love" }, "love")).toBe("love");
    expect(settledReaction({ result: true, currentReaction: null }, "love")).toBeNull();
  });
  it("maps /request_vote's currentVote back to a reaction", () => {
    expect(settledReaction({ result: true, currentVote: true }, "like")).toBe("like");
    expect(settledReaction({ result: true, currentVote: null }, "like")).toBeNull();
    expect(settledReaction({ result: true, currentVote: false }, "dislike")).toBe("dislike");
  });
  it("says nothing when the answer has neither", () => {
    expect(settledReaction({ result: true }, "like")).toBeUndefined();
    expect(settledReaction(undefined, "like")).toBeUndefined();
  });
});
