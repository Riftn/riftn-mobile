import { dropReplyMention } from "../../libs/reply-mention";

describe("dropReplyMention", () => {
  it("takes the untouched @name off and keeps the rest", () => {
    expect(dropReplyMention("@anna ", "anna")).toBe("");
    expect(dropReplyMention("@anna thanks!", "anna")).toBe("thanks!");
  });

  it("leaves text that no longer starts with the @name", () => {
    expect(dropReplyMention("hi @anna", "anna")).toBe("hi @anna");
    expect(dropReplyMention("@annabel hi", "anna")).toBe("@annabel hi");
    expect(dropReplyMention("hello", null)).toBe("hello");
  });
});
