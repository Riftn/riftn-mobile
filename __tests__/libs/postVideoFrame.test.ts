jest.mock("expo-file-system/legacy", () => ({ getInfoAsync: jest.fn() }));
jest.mock("expo-video-thumbnails", () => ({ getThumbnailAsync: jest.fn() }));
jest.mock("../../libs/storage", () => ({ storage: {} }));

import { getInfoAsync } from "expo-file-system/legacy";
import { getThumbnailAsync } from "expo-video-thumbnails";
import { captureVideoCover, captureVideoCoverFrame, musicOpeningFrame, withVideoFrameSize } from "../../libs/videoCover";
import { fitVideoBox } from "../../libs/dm-video-options";
import { cropPayload, fitCropRect } from "../../libs/video-crop";

const portrait = { uri: "file:///frame.jpg", width: 540, height: 960 };

it.each([[0, 0], [1920, 1080], [1080, 1920]])(
  "fits the whole portrait frame for a %i by %i picker result",
  (width, height) => {
    const video = withVideoFrameSize({ width, height }, portrait);
    const box = fitVideoBox(video.width, video.height, {}, 360, 320);
    expect([box.boxW, box.boxH]).toEqual([180, 320]);
    expect(cropPayload(fitCropRect(9 / 16, box.boxW / box.boxH))).toBeUndefined();
    expect(fitVideoBox(video.width, video.height, { rotate: 90 }, 320, 320)).toMatchObject({
      boxW: 320, boxH: 180,
    });
  },
);

it("keeps the original resolution and ignores unusable frames", () => {
  const track = { width: 1920, height: 1080 };
  expect(withVideoFrameSize(track, portrait)).toEqual({ width: 1080, height: 1920 });
  expect(withVideoFrameSize(track, { width: 0, height: 960 })).toBe(track);
  expect(withVideoFrameSize(track, { width: 640, height: 360 })).toBe(track);
});

it("uses frame zero for music only when it has a readable picture", async () => {
  (getThumbnailAsync as jest.Mock).mockResolvedValueOnce(portrait).mockResolvedValueOnce(portrait).mockRejectedValueOnce(new Error("decode"));
  (getInfoAsync as jest.Mock).mockResolvedValueOnce({ exists: true, size: 50000 }).mockResolvedValueOnce({ exists: true, size: 100 });
  expect(await musicOpeningFrame("song.mov")).toBe(portrait.uri);
  expect(getThumbnailAsync).toHaveBeenLastCalledWith("song.mov", expect.objectContaining({ time: 0 }));
  expect(await musicOpeningFrame("fade.mov")).toBeNull();
  expect(await musicOpeningFrame("error.mov")).toBeNull();
});

it("uses the selected nonblank frame and keeps the URI-only cover API", async () => {
  (getThumbnailAsync as jest.Mock).mockResolvedValueOnce({ ...portrait, uri: "black.jpg" }).mockResolvedValue(portrait);
  (getInfoAsync as jest.Mock).mockResolvedValueOnce({ exists: true, size: 100 }).mockResolvedValue({ exists: true, size: 50000 });
  expect(await captureVideoCoverFrame("clip.mov")).toEqual(portrait);
  expect(await captureVideoCover("clip.mov")).toBe(portrait.uri);
});
