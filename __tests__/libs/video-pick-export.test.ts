import { Platform } from "react-native";
import { pickWithVideoExport, resetVideoExportForTests, videoPickOptions } from "../../libs/video-pick-export";

jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("expo-image-picker", () => ({ VideoExportPreset: { Passthrough: 0, H264_1920x1080: 7 } }));
const mockShrink = jest.fn();
let mockSupported = false;
jest.mock("../../modules/media-bridge", () => ({
  videoShrinkSupported: () => mockSupported,
  shrinkVideo: (...args: unknown[]) => mockShrink(...args),
}));

beforeEach(() => {
  Platform.OS = "ios";
  mockSupported = false;
  mockShrink.mockReset();
  resetVideoExportForTests();
});

it("asks iPhone for the 1080p H.264 export", () => {
  expect(videoPickOptions()).toEqual({ videoExportPreset: 7 });
});

it("leaves Android picks alone", () => {
  Platform.OS = "android";
  expect(videoPickOptions()).toEqual({});
});

it("falls back to the original once when the export fails, and stays off", async () => {
  const launch = jest.fn()
    .mockRejectedValueOnce(new Error("export failed"))
    .mockResolvedValue({ canceled: false, assets: [{ uri: "file://a.mov" }] });
  const res = await pickWithVideoExport(launch);
  expect(res).toEqual({ canceled: false, assets: [{ uri: "file://a.mov" }] });
  expect(launch).toHaveBeenNthCalledWith(1, { videoExportPreset: 7 });
  expect(launch).toHaveBeenNthCalledWith(2, {});
  expect(videoPickOptions()).toEqual({});
});

it("passes through errors when no export was asked for", async () => {
  Platform.OS = "android";
  const launch = jest.fn().mockRejectedValue(new Error("no permission"));
  await expect(pickWithVideoExport(launch)).rejects.toThrow("no permission");
  expect(launch).toHaveBeenCalledTimes(1);
});

it("Android: shrinks a 4K pick to 1080p when the build can", async () => {
  Platform.OS = "android";
  mockSupported = true;
  mockShrink.mockResolvedValue("file://shrunk.mp4");
  const launch = jest.fn().mockResolvedValue({ canceled: false, assets: [{ uri: "file://big.mov", type: "video", width: 2160, height: 3840, fileName: "big.mov", fileSize: 167e6 }] });
  const res: any = await pickWithVideoExport(launch);
  expect(mockShrink).toHaveBeenCalledWith("file://big.mov", 1080);
  expect(res.assets[0]).toMatchObject({ uri: "file://shrunk.mp4", width: 1080, height: 1920, fileName: "big.mp4", mimeType: "video/mp4", fileSize: undefined });
});

it("Android: leaves 1080p and smaller alone", async () => {
  Platform.OS = "android";
  mockSupported = true;
  const asset = { uri: "file://a.mp4", type: "video", width: 1080, height: 1920 };
  const res: any = await pickWithVideoExport(jest.fn().mockResolvedValue({ canceled: false, assets: [asset] }));
  expect(mockShrink).not.toHaveBeenCalled();
  expect(res.assets[0]).toBe(asset);
});

it("Android: keeps the original when the shrink fails, and stops trying", async () => {
  Platform.OS = "android";
  mockSupported = true;
  mockShrink.mockRejectedValue(new Error("no encoder"));
  const asset = { uri: "file://big.mov", type: "video", width: 3840, height: 2160 };
  const launch = jest.fn().mockResolvedValue({ canceled: false, assets: [asset] });
  expect(((await pickWithVideoExport(launch)) as any).assets[0]).toBe(asset);
  await pickWithVideoExport(launch);
  expect(mockShrink).toHaveBeenCalledTimes(1);
});

it("Android: older builds without the shrink send the original", async () => {
  Platform.OS = "android";
  const asset = { uri: "file://big.mov", type: "video", width: 3840, height: 2160 };
  const res: any = await pickWithVideoExport(jest.fn().mockResolvedValue({ canceled: false, assets: [asset] }));
  expect(res.assets[0]).toBe(asset);
});
