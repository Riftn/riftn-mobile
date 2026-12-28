import { defaultCustomDays, rangeForDays, reachWindow, shiftDay } from "../../libs/reach-sources";
import type { PostStats } from "../../services/post-stats.service";

const stats: Pick<PostStats, "sources" | "engaged" | "daily"> = {
  daily: {
    days: ["2026-12-01", "2026-12-02", "2026-12-03"],
    signedIn: [520, 250, 90],
    signedOut: [230, 110, 40],
    likes: [0, 0, 0],
    tips: [0, 0, 0],
  },
  sources: {
    since: "2026-12-10T00:00:00.000Z",
    ranges: {
      "24h": { impressions: 640, views: 210, bySource: { feed: 210 } },
      "7": { impressions: 3900, views: 1290, bySource: { feed: 1290 } },
      "30": { impressions: 5800, views: 1900, bySource: { feed: 1900 } },
      "90": { impressions: 5800, views: 1900, bySource: { feed: 1900 } },
      all: { impressions: 5800, views: 1900, bySource: { feed: 1900 } },
    },
    daily: { imp: [2600, 2200, 1000], src: { feed: [420, 330, 162], link: [190, 150, 59] } },
  },
  engaged: {
    kind: "read",
    since: "2026-12-10T00:00:00.000Z",
    ranges: {
      "24h": { sessions: 74, seconds: 2400, avgSeconds: 32, finishedPct: 61 },
      "7": { sessions: 520, seconds: 18200, avgSeconds: 35, finishedPct: 58 },
      "30": { sessions: 690, seconds: 23460, avgSeconds: 34, finishedPct: 57 },
      "90": { sessions: 690, seconds: 23460, avgSeconds: 34, finishedPct: 57 },
      all: { sessions: 690, seconds: 23460, avgSeconds: 34, finishedPct: 57 },
    },
    daily: { sessions: [360, 220, 110], seconds: [12600, 7260, 3600], finished: [210, 125, 60] },
  },
};

describe("reachWindow", () => {
  it("uses the server totals for preset ranges", () => {
    const w = reachWindow(stats, "7")!;
    expect(w.reach.impressions).toBe(3900);
    expect(w.engaged?.sessions).toBe(520);
    expect(w.people).toBe(520 + 250 + 90 + 230 + 110 + 40);
  });

  it("adds up the picked days for a custom range", () => {
    const w = reachWindow(stats, "custom", { from: "2026-12-02", to: "2026-12-03" })!;
    expect(w.reach).toEqual({ impressions: 3200, views: 330 + 162 + 150 + 59, bySource: { feed: 492, link: 209 } });
    expect(w.engaged).toEqual({ sessions: 330, seconds: 10860, avgSeconds: 33, finishedPct: 56 });
    expect(w.people).toBe(250 + 90 + 110 + 40);
  });

  it("default custom range and day steps", () => {
    expect(defaultCustomDays(stats.daily!.days)).toEqual({ from: "2026-12-01", to: "2026-12-03" });
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("other tabs never see a Reach-only range", () => {
    expect(rangeForDays("24h")).toBe("7");
    expect(rangeForDays("custom")).toBe("30");
    expect(rangeForDays("all")).toBe("all");
  });
});
