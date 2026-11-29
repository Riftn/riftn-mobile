import { Platform } from "react-native";
import { pickWithVideoExport, resetVideoExportForTests, videoPickOptions } from "../../libs/video-pick-export";

jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("expo-image-picker", () => ({ VideoExportPreset: { Passthrough: 0, H264_1920x1080: 7 } }));

beforeEach(() => {
  Platform.OS = "ios";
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
