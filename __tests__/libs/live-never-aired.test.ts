const mockGet = jest.fn();
const mockDelete = jest.fn(async (_id: unknown) => ({}));
jest.mock("../../services/live.service", () => ({ getLiveStream: (id: string) => mockGet(id) }));
jest.mock("../../services/nft.service", () => ({ deletePost: (id: unknown) => mockDelete(id) }));
import { removeIfNeverAired } from "../../libs/live-never-aired";

describe("removing the post of a live that never aired", () => {
  beforeEach(() => { mockGet.mockReset(); mockDelete.mockClear(); });

  it("keeps a live the server saw on air", async () => {
    mockGet.mockResolvedValue({ address: "0x1", startedAt: "2026-12-26T15:08:00Z" });
    expect(await removeIfNeverAired(11545, "s")).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("keeps it when the server cannot be asked", async () => {
    mockGet.mockRejectedValue(new Error("502"));
    expect(await removeIfNeverAired(11545, "s")).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("removes one that never started", async () => {
    mockGet.mockResolvedValue({ result: { address: "0x1" } });
    expect(await removeIfNeverAired(11545, "s")).toBe(true);
    expect(mockDelete).toHaveBeenCalledWith(11545);
  });
});
