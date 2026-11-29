import { splitAcronyms } from "../../libs/acronyms";

describe("splitAcronyms", () => {
  it("finds whole capitalised abbreviations", () => {
    expect(splitAcronyms("ICYMI: new drop, DYOR.")).toEqual([
      { acronym: "ICYMI", meaning: "In case you missed it" },
      ": new drop, ",
      { acronym: "DYOR", meaning: "Do your own research" },
      ".",
    ]);
  });
  it("leaves lowercase, glued and tagged words alone", () => {
    expect(splitAcronyms("imo #IMO $ATH IMOS xIMO")).toEqual(["imo #IMO $ATH IMOS xIMO"]);
  });
  it("prefers the longest match", () => {
    expect(splitAcronyms("IMHO")).toEqual([{ acronym: "IMHO", meaning: "In my humble opinion" }]);
  });
});
