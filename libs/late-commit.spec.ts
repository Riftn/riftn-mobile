import { afterLateCommit, LATE_COMMIT_MS } from "./late-commit";

const sent = (text: string) => ({ text, at: 1000 });

describe("afterLateCommit", () => {
  it("drops the sent message when the keyboard reports it again", () => {
    expect(afterLateCommit(sent("good morning"), "good morning", 1100)).toBe("");
    expect(afterLateCommit(sent("good morning"), "good morning ", 1100)).toBe("");
  });
  it("drops it with its last word corrected", () => {
    expect(afterLateCommit(sent("good mornin"), "good morning", 1100)).toBe("");
    expect(afterLateCommit(sent("helo"), "hello", 1100)).toBe("");
  });
  it("keeps only what was typed after it", () => {
    expect(afterLateCommit(sent("good morning"), "good morning all", 1100)).toBe("all");
  });
  it("leaves ordinary typing alone", () => {
    expect(afterLateCommit(sent("good morning"), "g", 1100)).toBeNull();
    expect(afterLateCommit(sent("good morning"), "ok then", 1100)).toBeNull();
    expect(afterLateCommit(sent("k"), "k", 1100)).toBeNull();
    expect(afterLateCommit(null, "good morning", 1100)).toBeNull();
    expect(afterLateCommit(sent("good morning"), "good morning", 1000 + LATE_COMMIT_MS + 1)).toBeNull();
  });
});
