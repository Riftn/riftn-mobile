import { buildStreamInfo, validateMonetization } from "../../libs/monetization";
import { isNftGateUnlocked, markNftGateUnlocked, nftGateCopies, nftGateIdOf, parseNftGateInput } from "../../libs/nft-gate";

const collection = "0x9f8012074d27F8596C0E5038477ACB52057BC934";

describe("NFT holder lock", () => {
  const state: any = {
    ppvEnabled: false, ppvData: { price: "", tokenSymbol: "DHB" },
    bountyEnabled: false, bountyData: { viewers: "", commenters: "", rewardPerPerson: "" },
    tokenGatedEnabled: true,
    tokenGateData: { minAmount: "2", tokenSymbol: "NFT #9679", contractAddress: collection, nftTokenId: "9679", nftChainId: 8453 },
    subscribersEnabled: false,
  };

  it("locks to the NFT on its own chain", () => {
    const info = buildStreamInfo(state, 56, 56);
    expect(info).toMatchObject({
      isLockContent: true,
      lockContentNftTokenId: "9679",
      lockContentChainIds: [8453],
      lockContentContractAddress: collection,
      lockContentTokenSymbol: "NFT #9679",
      lockContentAmount: 2,
    });
    expect(validateMonetization(state, 56)).toBeNull();
  });

  it("refuses an NFT lock without a collection", () => {
    const broken = { ...state, tokenGateData: { ...state.tokenGateData, contractAddress: "" } };
    expect(validateMonetization(broken, 56)).toBeTruthy();
  });

  it("reads the lock off any reader post", () => {
    expect(nftGateIdOf({ lockContentNftTokenId: "9679" })).toBe("9679");
    expect(nftGateIdOf({ lockContentTokenSymbol: "NFT #9679" })).toBe("9679");
    expect(nftGateIdOf({ lockContentTokenSymbol: "DHB" })).toBeNull();
  });

  it("parses links and counts whole fractions", () => {
    expect(parseNftGateInput("https://riftn.com/app/post/9679-vulcan")).toBe("9679");
    expect(parseNftGateInput("#9679")).toBe("9679");
    expect(parseNftGateInput("hello")).toBeNull();
    expect(nftGateCopies("")).toBe(1);
    expect(nftGateCopies("2.5")).toBe(3);
  });

  it("remembers an unlock per wallet and post", () => {
    markNftGateUnlocked("0xAbC", 9701);
    expect(isNftGateUnlocked("0xabc", "9701")).toBe(true);
    expect(isNftGateUnlocked("0xdef", "9701")).toBe(false);
    expect(isNftGateUnlocked("0xabc", "9702")).toBe(false);
  });
});
