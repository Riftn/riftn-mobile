import { buildStreamInfo, validateMonetization } from "../../libs/monetization";

const state = (bountyData: Record<string, string>): any => ({
  ppvEnabled: false,
  ppvData: { price: "" },
  bountyEnabled: true,
  bountyData: { viewers: "", commenters: "", rewardPerPerson: "5", ...bountyData },
  tokenGatedEnabled: false,
  tokenGateData: { minAmount: "" },
});

describe("like and follow bounties", () => {
  it("accepts a bounty with only likes and follows", () => {
    const m = state({ viewers: "0", likes: "20", follows: "10" });
    expect(validateMonetization(m, 56)).toBeNull();
    const info = buildStreamInfo(m, 56, 56);
    expect(info.addBountyFirstXLikes).toBe(20);
    expect(info.addBountyFirstXFollows).toBe(10);
  });

  it("leaves the keys off when nobody is paid for likes or follows", () => {
    const info = buildStreamInfo(state({ viewers: "10" }), 56, 56);
    expect(info.addBountyFirstXLikes).toBeUndefined();
    expect(info.addBountyFirstXFollows).toBeUndefined();
  });

  it("still refuses a bounty that pays nobody", () => {
    expect(validateMonetization(state({ viewers: "0", likes: "0", follows: "" }), 56)).toBeTruthy();
  });
});
