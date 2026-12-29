const mockPost = jest.fn();
jest.mock("../../libs/api.client", () => ({ apiClient: { post: (...a: unknown[]) => mockPost(...a), get: jest.fn() } }));

import { mintExistingPost } from "../../services/nft.service";

describe("mintExistingPost", () => {
  beforeEach(() => mockPost.mockReset());

  it("keeps the signature when the server answers flat with result: true", async () => {
    mockPost.mockResolvedValue({ result: true, r: "0xr", s: "0xs", v: 27, timestamp: 1, createdTokenId: "9", chainId: 56, supply: 4000 });
    const sig: any = await mintExistingPost(9, 56, { supply: 4000 });
    expect(sig.r).toBe("0xr");
    expect(sig.timestamp).toBe(1);
    expect(sig.supply).toBe(4000);
    expect(mockPost).toHaveBeenCalledWith("/mint_existing", { tokenId: 9, chainId: 56, supply: 4000 }, { isAuthRequired: true });
  });

  it("still unwraps a nested result object", async () => {
    mockPost.mockResolvedValue({ data: { result: { r: "0xr", s: "0xs", v: 28, timestamp: 2 } } });
    const sig: any = await mintExistingPost(9);
    expect(sig.v).toBe(28);
  });
});
