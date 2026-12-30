import { getDefaultVisibility } from "../post-visibility";

describe("getDefaultVisibility", () => {
  it("starts new posts as followers only when the account chose private", () => {
    expect(getDefaultVisibility({ defaultPostVisibility: "private" })).toBe("followers");
  });
  it("is public for everyone else", () => {
    expect(getDefaultVisibility({ defaultPostVisibility: "public" })).toBe("public");
    expect(getDefaultVisibility({})).toBe("public");
    expect(getDefaultVisibility(undefined)).toBe("public");
  });
});
