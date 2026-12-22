import { dropReplyMention, replyIsEmpty, replyMention } from "../../libs/reply-mention";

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

describe('reply box that opens with the name', () => {
  it('opens with the name and a space', () => {
    expect(replyMention('assistant')).toBe('@assistant ');
    expect(replyMention(null)).toBe('');
  });
  it('does not send the name alone', () => {
    expect(replyIsEmpty('@assistant ', 'assistant')).toBe(true);
    expect(replyIsEmpty('   ', null)).toBe(true);
    expect(replyIsEmpty('@assistant thanks', 'assistant')).toBe(false);
    expect(replyIsEmpty('thanks', 'assistant')).toBe(false);
  });
});
