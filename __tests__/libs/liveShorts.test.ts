jest.mock("../../libs/live-ingest", () => ({ hlsUrlFor: (r: any) => r.hls || null, liveThumbnailFor: () => null }));
jest.mock("../../libs/misc", () => ({ buildCdnPath: (p: string) => p, getAvatarUrl: (p: string) => p }));

import { interleaveLive, isVerticalFeedLive, scrollerRooms, toLiveSlide } from "../../libs/live-shorts";

describe("Scroller LIVE", () => {
  const old = { _id: "old", status: "ENDED", endedAt: "2026-04-01", recording: { status: "ready", url: "old.mp4" } };
  const recent = { ...old, _id: "recent", endedAt: "2026-04-02", recording: { status: "ready", url: "recent.mp4" } };
  const room = { _id: "room", status: "LIVE", hls: "stream.m3u8" };

  it("only pages through on-air rooms when one is available", () => {
    expect(scrollerRooms([old, room, recent, room]).map(s => s.url)).toEqual(["stream.m3u8"]);
  });
  it("starts at the latest playable replay and keeps older recordings reachable", () => {
    const slides = scrollerRooms([old, { ...room, plans: ["sub"] }, recent, old]);
    expect(slides.map(s => s.url)).toEqual(["recent.mp4", "old.mp4"]);
    expect(slides.every(s => s.replay && s.viewers === null)).toBe(true);
  });
  it("excludes gated, incomplete and unsafe recordings", () => {
    expect(scrollerRooms([{ ...old, isLocked: true }, { ...old, contentRating: "mature" },
      { ...old, recording: { status: "pending", url: "pending.mp4" } }])).toEqual([]);
  });
});

const live = (id: string) => toLiveSlide({ _id: id, status: "LIVE", hls: "https://x/" + id, account: { username: id } });

describe("lives in Shorts", () => {
  it("only offers open, safe streams that are on air", () => {
    expect(isVerticalFeedLive({ status: "LIVE", hls: "u" })).toBe(true);
    expect(isVerticalFeedLive({ status: "OFFLINE", hls: "u" })).toBe(false);
    expect(isVerticalFeedLive({ status: "LIVE", hls: "u", plans: ["p"] })).toBe(false);
    expect(isVerticalFeedLive({ status: "LIVE", hls: "u", streamInfo: { isPayPerView: true } })).toBe(false);
    expect(isVerticalFeedLive({ status: "LIVE", hls: "u", contentRating: "mature" })).toBe(false);
    expect(isVerticalFeedLive({ status: "LIVE" })).toBe(false);
  });

  it("never moves the short the viewer opened on", () => {
    const shorts = Array.from({ length: 14 }, (_, i) => i);
    const out = interleaveLive(shorts, [live("a"), live("b"), live("c")], 2);
    expect(out.slice(0, 3)).toEqual([0, 1, 2]);
    expect(out.filter((x: any) => x?.__liveSlide).length).toBe(2);
    expect((out[8] as any).id).toBe("live-a");
    expect(interleaveLive(shorts, [], 0)).toBe(shorts);
  });
});

describe('live slide viewers', () => {
  it('shows how many are watching now, or nothing', () => {
    expect(toLiveSlide({ _id: 'a', status: 'LIVE', viewerCount: 8, totalViews: 32 }).viewers).toBe(8);
    expect(toLiveSlide({ _id: 'b', status: 'LIVE', totalViews: 32 }).viewers).toBeNull();
  });
});
