import { dmTipSize, takeDmTipFlight } from "../libs/post-gifts";

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

describe("private tip gifts", () => {
  it("sizes a dollar tip by the tokens it buys", () => {
    expect(dmTipSize(5, "USDC")).toBe(5000);
    expect(dmTipSize(500, "DHB")).toBe(500);
  });

  it("flies once, even when the line comes back under a new id", () => {
    expect(takeDmTipFlight("c1", 500, ago(2_000))).toBe(true);
    expect(takeDmTipFlight("c1", 500, ago(0))).toBe(false);
    expect(takeDmTipFlight("c1", 900, ago(0))).toBe(true);
  });

  it("leaves old tips still", () => {
    expect(takeDmTipFlight("c2", 500, ago(120_000))).toBe(false);
  });
});
