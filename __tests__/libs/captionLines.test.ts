import { needsMoreLines } from "../../libs/caption-lines";

// A post's text on a 360 wide phone: 320 points of 15.75 type.
const cut = (text: string, limit = 2) => needsMoreLines(text, limit, 320, 15.75);

describe("needsMoreLines", () => {
  it("knows a long caption before it is laid out", () => {
    expect(cut("we need one in our living room by tomorrow morning. the toddler accused the cat of stealing his sock and demanded a trial")).toBe(true);
    expect(cut("Dear Riftnesses and Riftners, I begin add a link comics on my website moggel.ch to every post from now on")).toBe(true);
  });

  it("leaves a caption that fits alone", () => {
    expect(cut("Town hall community --video room\nI am in the room Costas @cryptowebpicks")).toBe(false);
    expect(cut("Jumping jack")).toBe(false);
    expect(cut("")).toBe(false);
  });

  it("counts line breaks, and not the blank ones at the end", () => {
    expect(cut("one\ntwo\nthree")).toBe(true);
    expect(cut("one\ntwo\n\n  ")).toBe(false);
  });

  it("counts wide letters and words longer than a line", () => {
    expect(cut("今天我们在客厅里讨论了很久关于猫和袜子的故事大家都笑了然后我们一起去吃晚饭")).toBe(false);
    expect(cut("今天我们在客厅里讨论了很久关于猫和袜子的故事大家都笑了然后我们一起去吃晚饭回家的时候已经很晚了")).toBe(true);
    expect(cut("a".repeat(120))).toBe(true);
  });
});
