import { fractionCardWords } from "../../libs/fractionWords";

describe("fractionCardWords", () => {
  it("never repeats the title shown beside the card", () => {
    expect(fractionCardWords("Night poem", { title: "Night poem", text: null })).toBe("");
    expect(fractionCardWords("Night poem", { title: "Night poem", text: "Night poem" })).toBe("");
    expect(fractionCardWords("Night poem", { title: "Night poem", text: "Night poem\nThe moon is up" })).toBe("The moon is up");
  });

  it("keeps the post's own words", () => {
    expect(fractionCardWords("Night poem", { title: "Night poem", text: "The moon is up" })).toBe("The moon is up");
    expect(fractionCardWords("The", { title: "The", text: "There was a moon" })).toBe("There was a moon");
  });

  it("shows the post's title when nothing beside the card does", () => {
    expect(fractionCardWords(null, { title: "Night poem", text: "The moon is up" })).toBe("Night poem");
    expect(fractionCardWords("", { title: null, text: "The moon is up" })).toBe("The moon is up");
    expect(fractionCardWords(null, null)).toBe("");
  });

  it("leaves the song tag out", () => {
    const tag = "[soundtrack:42:Moon%20Song:kai]";
    expect(fractionCardWords("Night poem", { title: "Night poem", text: `${tag} The moon is up` })).toBe("The moon is up");
    expect(fractionCardWords("Night poem", { title: "Night poem", text: `${tag}\nNight poem` })).toBe("");
  });
});
