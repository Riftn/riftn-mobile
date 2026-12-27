import { createChatRestorer } from "../../libs/chat-restore";

describe("createChatRestorer", () => {
  it("puts a failed line back in an empty box", () => {
    expect(createChatRestorer()("", "hello")).toBe("hello");
  });
  it("never replaces something new being typed", () => {
    expect(createChatRestorer()("next line", "hello")).toBe("next line");
  });
  it("keeps every line that failed together", () => {
    const restore = createChatRestorer();
    expect(restore(restore("", "one"), "two")).toBe("one two");
  });
});
