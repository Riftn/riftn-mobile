const mockOpenUrl = jest.fn(async () => true);
const mockBrowser = jest.fn(async () => undefined);
jest.mock("react-native", () => ({ Linking: { openURL: (...a: unknown[]) => (mockOpenUrl as any)(...a), canOpenURL: async () => true }, Platform: { OS: "ios" } }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: (...a: unknown[]) => (mockBrowser as any)(...a) }));
jest.mock("../../libs/deeplink.events", () => ({ emitStageDeepLink: jest.fn(), emitMomentLink: jest.fn(() => false) }));

import { emitStageDeepLink } from "../../libs/deeplink.events";
import { openInApp } from "../../libs/links.utils";

describe("voice room links", () => {
  beforeEach(() => jest.clearAllMocks());
  it("open the room in the app, in both link shapes", async () => {
    await openInApp("https://riftn.com/stages/21?t=41");
    expect(emitStageDeepLink).toHaveBeenLastCalledWith({ shortId: 21, startSeconds: 41 });
    await openInApp("https://riftn.com/stage/0f1fc0e0-75c2-4b2f-8361-45f1de27e7c1");
    expect(emitStageDeepLink).toHaveBeenLastCalledWith({ id: "0f1fc0e0-75c2-4b2f-8361-45f1de27e7c1" });
    expect(mockBrowser).not.toHaveBeenCalled();
  });
  it("leave other sites in the browser", async () => {
    await openInApp("https://example.com/stages/21");
    expect(emitStageDeepLink).not.toHaveBeenCalled();
    expect(mockBrowser).toHaveBeenCalledTimes(1);
  });
  it("open outside Riftn when the page in the app is stuck, but not on a double tap", async () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(9e12);
    mockBrowser.mockResolvedValue({ type: "locked" } as any);
    await openInApp("https://example.com/a");
    expect(mockOpenUrl).toHaveBeenCalledWith("https://example.com/a");
    await openInApp("https://example.com/a");
    expect(mockOpenUrl).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });
});
