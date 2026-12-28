jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
const mockRelease = jest.fn(() => Promise.resolve());
let mockClaimed = false;
jest.mock("../../libs/audioSession", () => ({
  releaseBackgroundPlayback: mockRelease,
  sessionClaimed: () => mockClaimed,
  sessionRecording: () => false,
}));
let mockAudible = false;
jest.mock("../../libs/mixWhenSilent", () => ({ mixWhenSilent: jest.fn(), somethingAudible: () => mockAudible }));

describe("mixOnLaunch", () => {
  beforeAll(() => jest.useFakeTimers());
  afterAll(() => jest.useRealTimers());

  it("sets the mixing session once on iOS when the app loads", () => {
    const { mixWithOtherAppsOnLaunch } = require("../../libs/mixOnLaunch");
    expect(mockRelease).toHaveBeenCalledTimes(1);
    mixWithOtherAppsOnLaunch();
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("hands the session back after native setup, unless something plays", () => {
    // 1.5 s: the call library's native setup took the session; nothing plays.
    jest.advanceTimersByTime(1500);
    expect(mockRelease).toHaveBeenCalledTimes(2);
    // 4 s: a song started meanwhile, so the session is left to it.
    mockAudible = true;
    jest.advanceTimersByTime(2500);
    expect(mockRelease).toHaveBeenCalledTimes(2);
  });
});
