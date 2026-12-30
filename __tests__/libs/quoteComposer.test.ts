import { quoteTargetId } from "../../libs/quoteComposer";

describe("quote composer targets", () => {
  it("accepts public post ids and leaves follower checks to the server", () => {
    expect(quoteTargetId("731", true, undefined, false)).toBe(731);
    expect(quoteTargetId(731, true, "followers", false)).toBe(731);
  });
  it("keeps private posts and disabled quotes out of the composer", () => {
    expect(quoteTargetId(731, false, "public", true)).toBeNull();
    expect(quoteTargetId(731, true, "nobody", false)).toBeNull();
    expect(quoteTargetId(731, true, "nobody", true)).toBe(731);
  });
  it("never opens a blank post for an unresolved source", () => {
    for (const id of [undefined, null, "", 0, "123preview", -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(quoteTargetId(id, true, undefined, false)).toBeNull();
    }
  });
});
