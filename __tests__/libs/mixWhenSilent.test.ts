jest.mock("react-native", () => ({ Platform: { OS: "ios" }, AppState: { addEventListener: jest.fn() } }));
const mockSetMode = jest.fn((_mode: unknown) => Promise.resolve());
jest.mock("expo-audio", () => ({ setAudioModeAsync: (m: unknown) => mockSetMode(m) }));
let mockFocus = false;
jest.mock("../../libs/audioFocus", () => ({ hasAudioFocus: () => mockFocus }));
let mockVideoSound = false;
jest.mock("../../libs/backgroundVideoAudio", () => ({ videoSoundPlaying: () => mockVideoSound }));
jest.mock("../../libs/liveAudioSession", () => ({ liveAudioHolders: () => 0 }));
jest.mock("../../libs/visualActivity", () => ({ visualActivity: { isCallBusy: () => false } }));
jest.mock("../../libs/stage-playback", () => ({ getStageRecordingPlayer: () => null }));

import * as session from "../../libs/audioSession";
import { settleMixing } from "../../libs/mixWhenSilent";

const lastMode = () => mockSetMode.mock.calls[mockSetMode.mock.calls.length - 1]?.[0] as Record<string, unknown> | undefined;

beforeEach(() => {
  mockSetMode.mockClear();
  mockFocus = false;
  mockVideoSound = false;
});

describe("mixWhenSilent", () => {
  it("hands a session a song took back to mixing once nothing plays", async () => {
    await session.configureForBackgroundPlayback();
    expect(lastMode()).toMatchObject({ interruptionMode: "doNotMix" });
    settleMixing();
    expect(lastMode()).toMatchObject({ interruptionMode: "mixWithOthers", playsInSilentMode: true });
    expect(session.sessionClaimed()).toBe(false);
  });

  it("leaves the session alone while something still plays with sound", async () => {
    await session.configureForBackgroundPlayback();
    mockFocus = true;
    mockSetMode.mockClear();
    settleMixing();
    mockFocus = false;
    mockVideoSound = true;
    settleMixing();
    expect(mockSetMode).not.toHaveBeenCalled();
    expect(session.sessionClaimed()).toBe(true);
  });

  it("never touches a recording session, and recording ends on a mixing playback session", async () => {
    await session.configureForRecording();
    mockSetMode.mockClear();
    settleMixing();
    expect(mockSetMode).not.toHaveBeenCalled();
    await session.releaseRecording();
    expect(lastMode()).toMatchObject({ allowsRecording: false, playsInSilentMode: true, interruptionMode: "mixWithOthers" });
  });

  it("does nothing when the session already mixes", async () => {
    await session.releaseBackgroundPlayback();
    mockSetMode.mockClear();
    settleMixing();
    expect(mockSetMode).not.toHaveBeenCalled();
  });
});
