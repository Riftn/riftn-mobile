jest.mock("../../services/post-stats.service", () => ({ sendWatchTime: jest.fn() }));
import { readReport, seenPercent } from "../../libs/read-time";

describe("read time", () => {
  it("percent of the post seen from the scroll position", () => {
    expect(seenPercent(0, 800, 400)).toBe(100);
    expect(seenPercent(0, 800, 1600)).toBe(50);
    expect(seenPercent(800, 800, 1600)).toBe(100);
    expect(seenPercent(0, 800, 0)).toBe(0);
  });

  it("only reports opens of 2 seconds or more, and only when something changed", () => {
    const s = { tokenId: 5, sessionId: "abc", seconds: 1, maxPct: 40, sentSeconds: 0, sentPct: 0 };
    expect(readReport(s)).toBeNull();
    s.seconds = 3;
    expect(readReport(s)).toEqual({ tokenId: 5, sessionId: "abc", seconds: 3, position: 40, duration: 100, kind: "read" });
    s.sentSeconds = 3;
    s.sentPct = 40;
    expect(readReport(s)).toBeNull();
  });
});
