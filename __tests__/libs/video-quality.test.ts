import { selectVideoQuality, videoQuality } from "../../libs/video-quality";

it("selects only supported video sizes, then clears the override in place", () => {
  const player = {
    availableVideoTracks: [
      { size: { width: 2160, height: 3840 } },
      { size: { width: 1920, height: 1080 } },
      { size: { width: 2560, height: 1440 }, isSupported: false },
    ],
    setVideoSize: jest.fn(), currentTime: 19, playing: false, muted: true,
  } as any;
  expect(videoQuality(player).choices).toEqual([2160, 1080]);
  selectVideoQuality(player, 1440);
  expect(player.setVideoSize).not.toHaveBeenCalled();
  selectVideoQuality(player, 2160);
  expect(videoQuality(player).selected).toBe(2160);
  selectVideoQuality(player, 0);
  expect(player.setVideoSize.mock.calls).toEqual([[2160, 3840], [0, 0]]);
  expect(player).toMatchObject({ currentTime: 19, playing: false, muted: true });
});
