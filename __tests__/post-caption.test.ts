import { displayPostTitle } from "../libs/post-caption";

describe("displayPostTitle", () => {
  it("does not repeat the start of the text as a title", () => {
    expect(displayPostTitle("Coffee beside an open book", "Coffee beside an open book. Then one chapter.")).toBe("");
    expect(displayPostTitle("Merry Christmas Eve ✨   Be...", "Merry Christmas Eve ✨ Bethlehem, where it began")).toBe("");
  });

  it("keeps a real title", () => {
    expect(displayPostTitle("Garden notes", "Basil grows well here.")).toBe("Garden notes");
    expect(displayPostTitle("Wait for it...", "Three days in Lisbon")).toBe("Wait for it...");
    expect(displayPostTitle("Garden notes", undefined)).toBe("Garden notes");
  });
});
