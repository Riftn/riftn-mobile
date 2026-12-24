const mockPost = jest.fn(() => Promise.resolve({ result: true }));
jest.mock("../../libs/api.client", () => ({ apiClient: { post: (...a: unknown[]) => mockPost(...(a as [])), get: jest.fn() } }));
jest.mock("../../libs/auth.utils", () => ({ getAuthToken: () => Promise.resolve("token") }));

import {
  _resetNowPlayingForTests,
  getLocalListening,
  getShowListening,
  syncCornerListening,
  syncRadioListening,
} from "../../libs/now-playing";

const bodies = () => mockPost.mock.calls.map((c) => (c as unknown as [string, Record<string, unknown>])[1]);
const flush = async () => { jest.advanceTimersByTime(700); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };

describe("now playing", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockPost.mockClear();
    _resetNowPlayingForTests();
  });
  afterEach(() => jest.useRealTimers());

  it("is on unless switched off", () => {
    expect(getShowListening(undefined)).toBe(true);
    expect(getShowListening({ showListening: "off" })).toBe(false);
  });

  it("reports the corner player once per change, not per tick", async () => {
    const track = { tokenId: "7", title: "Night drive", artist: "Arly", audioUrl: "x" };
    for (let i = 0; i < 5; i++) syncCornerListening({ tokenId: "7", track, isPlaying: true, currentTime: 10 + i * 0.1, duration: 200 });
    await flush();
    expect(bodies()).toEqual([{ kind: "song", id: "7", position: 11, duration: 200, paused: false }]);
    syncCornerListening({ tokenId: "7", track, isPlaying: false, currentTime: 11, duration: 200 });
    await flush();
    expect(bodies()[1]).toMatchObject({ paused: true });
    expect(getLocalListening()).toMatchObject({ id: "7", title: "Night drive", paused: true });
    syncCornerListening({ tokenId: null, track: null, isPlaying: false, currentTime: 0, duration: 0 });
    await flush();
    expect(bodies()[2]).toEqual({ stop: true });
  });

  it("reports radio while it plays and clears it when it stops", async () => {
    const station = { stationuuid: "9617a958-0601-11e8-ae97-52543be04c81", name: "Jazz FM", country: "UK", favicon: "https://x/y.png" };
    syncRadioListening({ station, isPlaying: true, isLoading: false });
    await flush();
    expect(bodies()[0]).toMatchObject({ kind: "radio", title: "Jazz FM", artist: "UK", artwork: "https://x/y.png" });
    syncRadioListening({ station, isPlaying: false, isLoading: false });
    await flush();
    expect(getLocalListening()).toBeNull();
    expect(bodies()[1]).toEqual({ stop: true });
  });
});
