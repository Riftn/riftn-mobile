jest.mock("react-native", () => ({ Platform: { OS: "ios" }, AppState: { addEventListener: jest.fn() } }));
const mockSetMode = jest.fn((_mode: unknown) => Promise.resolve());
jest.mock("expo-audio", () => ({ setAudioModeAsync: (m: unknown) => mockSetMode(m) }));
let mockBroadcasting = 0;
jest.mock("../../libs/liveAudioSession", () => ({ liveAudioHolders: () => mockBroadcasting }));
let mockInCall = false;
jest.mock("../../libs/callAudioSession", () => ({ callHoldsAudio: () => mockInCall }));
const mockSettle = jest.fn();
jest.mock("../../libs/mixWhenSilent", () => ({ mixWhenSilent: () => mockSettle() }));

import { holdViewerAudio, liveViewerAudible } from "../../libs/liveViewerAudio";

beforeEach(() => {
  jest.useFakeTimers();
  mockSetMode.mockClear();
  mockSettle.mockClear();
  mockBroadcasting = 0;
  mockInCall = false;
});

describe("holdViewerAudio", () => {
  it("puts a watched live on media volume once its sound has started", () => {
    const release = holdViewerAudio();
    expect(liveViewerAudible()).toBe(true);
    jest.advanceTimersByTime(600);
    expect(mockSetMode).toHaveBeenCalledWith(expect.objectContaining({ allowsRecording: false, playsInSilentMode: true }));
    release();
    expect(liveViewerAudible()).toBe(false);
    expect(mockSettle).toHaveBeenCalledTimes(1);
  });

  it("stays away while this phone is on a call or on air", () => {
    mockInCall = true;
    holdViewerAudio()();
    const first = holdViewerAudio();
    jest.advanceTimersByTime(2000);
    first();
    mockInCall = false;
    mockBroadcasting = 1;
    const second = holdViewerAudio();
    jest.advanceTimersByTime(2000);
    second();
    expect(mockSetMode).not.toHaveBeenCalled();
  });

  it("writes nothing after the live was left", () => {
    holdViewerAudio()();
    jest.advanceTimersByTime(2000);
    expect(mockSetMode).not.toHaveBeenCalled();
  });
});
