import { Platform } from "react-native";
import { getMyPremium } from "../../services/premium.service";
import { pickPostVideo } from "../../libs/post-video-pick";

jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("expo-image-picker", () => ({
  VideoExportPreset: { Passthrough: 0, H264_1920x1080: 7 },
  UIImagePickerPreferredAssetRepresentationMode: { Current: "current" },
}));
jest.mock("../../services/premium.service", () => ({ getMyPremium: jest.fn() }));
const mockShrink = jest.fn();
jest.mock("../../modules/media-bridge", () => ({
  videoShrinkSupported: () => true,
  shrinkVideo: (...args: unknown[]) => mockShrink(...args),
}));

it.each(["paid", "seat", "staking"])("keeps iOS assets for %s", async source => {
  (getMyPremium as jest.Mock).mockResolvedValue({ plan: "extra", source });
  const launch = jest.fn().mockResolvedValue(null);
  await pickPostVideo(launch);
  expect(launch).toHaveBeenCalledWith({ videoExportPreset: 0, preferredAssetRepresentationMode: "current", quality: 1 });
});

it("keeps standard export without a plan", async () => {
  (getMyPremium as jest.Mock).mockResolvedValue({ plan: null });
  const launch = jest.fn().mockResolvedValue(null);
  await pickPostVideo(launch);
  expect(launch).toHaveBeenCalledWith({ videoExportPreset: 7 });
});

it("skips Android shrink for Premium", async () => {
  Object.assign(Platform, { OS: "android" });
  (getMyPremium as jest.Mock).mockResolvedValue({ plan: "family" });
  const result = { assets: [{ type: "video", uri: "file:source", width: 3840, height: 2160 }] };
  expect(await pickPostVideo(async () => result)).toBe(result);
  expect(mockShrink).not.toHaveBeenCalled();
});
