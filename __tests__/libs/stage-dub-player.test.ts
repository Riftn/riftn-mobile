const mockWrite = jest.fn(async () => undefined);
jest.mock("expo-file-system/legacy", () => ({ cacheDirectory: "file:///cache/", EncodingType: { Base64: "base64" }, writeAsStringAsync: () => mockWrite() }));
jest.mock("react-native-agora", () => ({
  MediaPlayerState: { PlayerStateOpenCompleted: 2, PlayerStatePlaybackCompleted: 5, PlayerStatePlaybackAllLoopsCompleted: 6, PlayerStateFailed: 100 },
}));

import { clipLength, createDubPlayer, DUCKED_VOLUME, FULL_VOLUME, speedFor } from "../../libs/stage-dub-player";

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
/** Base64 for this many milliseconds of the service's MP3. */
const speech = (ms: number) => "A".repeat(Math.round((ms * 16) / 3));

function setup() {
  let observer: any;
  const player = {
    registerPlayerSourceObserver: (o: any) => { observer = o; },
    unregisterPlayerSourceObserver: jest.fn(),
    open: jest.fn(() => 0), play: jest.fn(() => 0), stop: jest.fn(() => 0), setPlaybackSpeed: jest.fn(() => 0),
  };
  const engine = { createMediaPlayer: () => player, destroyMediaPlayer: jest.fn(), adjustPlaybackSignalVolume: jest.fn() };
  const broken = jest.fn();
  const dub = createDubPlayer(() => engine as any, broken);
  return { player, engine, broken, dub, state: async (value: number) => { observer.onPlayerSourceStateChanged(value, 0); await flush(); } };
}

describe("translated lines in a stage", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("reads one line at a time and lowers the room only meanwhile", async () => {
    const { player, engine, dub, state } = setup();
    dub.add(speech(1000));
    dub.add(speech(1000));
    await flush();
    expect(engine.adjustPlaybackSignalVolume).toHaveBeenLastCalledWith(DUCKED_VOLUME);
    expect(player.open).toHaveBeenCalledTimes(1);
    await state(2);
    expect(player.play).toHaveBeenCalledTimes(1);
    await state(5);
    expect(player.open).toHaveBeenCalledTimes(2);
    await state(6); // the first line's end, reported twice
    expect(player.open).toHaveBeenCalledTimes(2);
    await state(2);
    await state(5);
    expect(engine.adjustPlaybackSignalVolume).toHaveBeenLastCalledWith(FULL_VOLUME);
  });

  it("plays a long line whole, and skips the oldest ones when far behind", async () => {
    const { player, dub, state } = setup();
    dub.add(speech(20_000));
    await flush();
    expect(player.open).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 6; i++) dub.add(speech(4000));
    let read = 0;
    while (player.open.mock.calls.length > read) { read += 1; await state(2); await state(5); }
    expect(read).toBe(4);
  });

  it("gives up when lines will not play, so nobody pays for silence", async () => {
    const { broken, dub, state } = setup();
    dub.add(speech(1000));
    dub.add(speech(1000));
    await flush();
    await state(100);
    expect(broken).not.toHaveBeenCalled();
    jest.advanceTimersByTime(8000);
    await flush();
    expect(broken).toHaveBeenCalledTimes(1);
  });

  it("puts the room back to full volume when stopped", async () => {
    const { engine, player, dub } = setup();
    dub.add(speech(1000));
    await flush();
    dub.stop();
    expect(engine.adjustPlaybackSignalVolume).toHaveBeenLastCalledWith(FULL_VOLUME);
    expect(engine.destroyMediaPlayer).toHaveBeenCalledWith(player);
  });

  it("knows how long a clip is and speeds up gently", () => {
    expect(Math.round(clipLength(speech(3000)))).toBe(3000);
    expect([0, 3000, 9000].map(speedFor)).toEqual([100, 110, 125]);
  });
});
