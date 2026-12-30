import { isRawId, personHandle, personName, shortWallet } from "./person-name";

describe("personName", () => {
  it("prefers the display name, then the username", () => {
    expect(personName({ displayName: "Michael Hales", username: "mikehalesuk" })).toBe("Michael Hales");
    expect(personName({ username: "mikehalesuk" })).toBe("mikehalesuk");
    expect(personName({ display_name: "Tess" })).toBe("Tess");
  });

  it("never returns a wallet address, id or shortened address", () => {
    const fallback = "Someone";
    expect(personName({ displayName: "0x6cf2e66cc78349e2842ccda021a18c9f3cce635c" }, fallback)).toBe(fallback);
    expect(personName({ username: "0x6cf2…635c" }, fallback)).toBe(fallback);
    expect(personName({ name: "6b23151759f2a1a02bbca3eb" }, fallback)).toBe(fallback);
    expect(personName(null, fallback)).toBe(fallback);
  });

  it("builds handles without raw ids", () => {
    expect(personHandle({ username: "tideline" })).toBe("@tideline");
    expect(personHandle({ username: "0x622a52642bab144ce5e2053fa6d234469bc80678" })).toBe("");
  });

  it("recognises raw ids but not normal names", () => {
    expect(isRawId("0x622a52642bab144ce5e2053fa6d234469bc80678")).toBe(true);
    expect(isRawId("CADIZfornia RIFTNER")).toBe(false);
    expect(shortWallet("0x622a52642bab144ce5e2053fa6d234469bc80678")).toBe("0x622a…0678");
  });
});
