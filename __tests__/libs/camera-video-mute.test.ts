import { canMuteCameraVideo, muteCameraVideo } from "../../modules/media-bridge";

const mockBridge: { muteCameraVideo?: (uri: string) => Promise<string> } = {};
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => mockBridge }));

describe("camera video mute before draft upload", () => {
  const source = "file:///capture.mov";

  it("fails closed on an older binary", async () => {
    delete mockBridge.muteCameraVideo;
    expect(canMuteCameraVideo()).toBe(false);
    await expect(muteCameraVideo(source)).rejects.toThrow();
  });

  it("never substitutes the recording for a failed or missing copy", async () => {
    mockBridge.muteCameraVideo = jest.fn()
      .mockRejectedValueOnce(new Error("Export failed"))
      .mockResolvedValueOnce("")
      .mockResolvedValueOnce(source);
    for (let i = 0; i < 3; i++) await expect(muteCameraVideo(source)).rejects.toThrow();
  });

  it("returns only the exported video", async () => {
    mockBridge.muteCameraVideo = jest.fn().mockResolvedValue("file:///silent.mp4");
    expect(canMuteCameraVideo()).toBe(true);
    await expect(muteCameraVideo(source)).resolves.toBe("file:///silent.mp4");
    expect(mockBridge.muteCameraVideo).toHaveBeenCalledWith(source);
  });
});
