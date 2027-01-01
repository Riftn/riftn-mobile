jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("../../config/env", () => ({ API_URL: "https://example.test/api" }));
import { bindQualityMaster, selectVideoQuality, videoQuality } from "../../libs/video-quality";

it("selects only supported video sizes, then clears the override in place", async () => {
  const player = {
    availableVideoTracks: [
      { size: { width: 2160, height: 3840 } },
      { size: { width: 1920, height: 1080 } },
      { size: { width: 2560, height: 1440 }, isSupported: false },
    ],
    selectVideoSizeAsync: jest.fn().mockResolvedValue(true), currentTime: 19, playing: false, muted: true,
  } as any;
  expect(videoQuality(player).choices).toEqual([2160, 1080]);
  await selectVideoQuality(player, 1440);
  expect(player.selectVideoSizeAsync).not.toHaveBeenCalled();
  await selectVideoQuality(player, 2160);
  expect(videoQuality(player).selected).toBe(2160);
  await selectVideoQuality(player, 0);
  expect(player.selectVideoSizeAsync.mock.calls).toEqual([[2160, 3840], [0, 0]]);
  expect(player).toMatchObject({ currentTime: 19, playing: false, muted: true });
});

it.each([true, false])("uses a single-variant iOS master, keeps playback state and returns to Auto (playing=%s)", async playing => {
  const { Platform } = require("react-native");
  Platform.OS = "ios";
  const master = "https://example.test/api/nfts/video/8/stream/master.m3u8?grant=" + "a".repeat(64);
  let onLoad: (event: any) => void;
  const audioTrack = { language: "en", label: "Audio" };
  const subtitleTrack = { language: "es", label: "Spanish" };
  const player: any = {
    playing, currentTime: 45, muted: false, volume: 0.4, playbackRate: 1.5,
    audioTrack, subtitleTrack, availableAudioTracks: [audioTrack], availableSubtitleTracks: [subtitleTrack],
    availableVideoTracks: [360, 1440].map(width => ({ size: { width, height: width * 16 / 9 } })),
    addListener: jest.fn((_event, fn) => { onLoad = fn; return { remove: jest.fn() }; }),
    replaceAsync: jest.fn(async (uri: string) => {
      Object.assign(player, { currentTime: 0, muted: true, volume: 1, playbackRate: 1,
        playing: false, audioTrack: null, subtitleTrack: null, availableVideoTracks: [] });
      onLoad({ videoSource: { uri } });
    }),
    play: () => { player.playing = true; }, pause: () => { player.playing = false; },
  };
  bindQualityMaster(player, master);
  await selectVideoQuality(player, 1440);
  expect(videoQuality(player).selected).toBe(1440);
  expect(videoQuality(player).choices).toEqual([1440, 360]);
  await selectVideoQuality(player, 0);
  expect(player.replaceAsync.mock.calls).toEqual([[master + "&quality=1440"], [master]]);
  expect(player).toMatchObject({ currentTime: 45, muted: false, volume: 0.4, playing, playbackRate: 1.5, audioTrack, subtitleTrack });
  Platform.OS = "android";
});
