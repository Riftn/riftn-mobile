jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
const mockRelease = jest.fn(() => Promise.resolve());
jest.mock("../../libs/audioSession", () => ({ releaseBackgroundPlayback: mockRelease }));

describe("mixOnLaunch", () => {
  it("sets the mixing session once on iOS when the app loads", () => {
    const { mixWithOtherAppsOnLaunch } = require("../../libs/mixOnLaunch");
    expect(mockRelease).toHaveBeenCalledTimes(1);
    mixWithOtherAppsOnLaunch();
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });
});
