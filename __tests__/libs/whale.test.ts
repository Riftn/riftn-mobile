import { isWhale } from "../../libs/whale";

describe("who counts as a whale", () => {
  it("starts at Killer Whale", () => {
    expect(isWhale({ badgeBalance: 60_000_000 } as any)).toBe(true);
    expect(isWhale({ badgeBalance: 12_000_000 } as any)).toBe(true);
    expect(isWhale({ badgeBalance: 20_000 } as any)).toBe(false);
    expect(isWhale(undefined as any)).toBe(false);
  });
});
