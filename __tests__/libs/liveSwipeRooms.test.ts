jest.mock("../../libs/live-ingest", () => ({ hlsUrlFor: (r: any) => r.playbackId || null, liveThumbnailFor: () => null }));
jest.mock("../../libs/misc", () => ({}));

import type { LiveStreamEntity } from "../../services/live.service";
import { liveSwipeDirection, liveSwipeNeighbour, swipeRooms } from "../../libs/live-swipe-rooms";

const row = (id: number, extra = {}) => ({
  _id: String(id).padStart(24, "0"), status: "LIVE", playbackId: "public",
  address: "creator", tokenId: id, ...extra,
} as LiveStreamEntity);

it("keeps public rooms in order and gives the next player only its own route identifiers", () => {
  const first = row(1, { streamKey: "ignored", startedAt: "2026-11-25T19:02:00Z" });
  const second = row(2, { streamInfo: "{}", startedAt: "2026-11-25T19:01:00Z" });
  expect(swipeRooms([second, first, first], () => false)).toEqual([
    { streamId: first._id, tokenId: 1, isLive: true },
    { streamId: second._id, tokenId: 2, isLive: true },
  ]);
});

it("skips unavailable, gated, blocked and malformed rows before choosing neighbors", () => {
  const excluded = [
    { status: "ENDED" }, { status: "SCHEDULED" }, { playbackId: null },
    { plansDetails: [{}] }, { streamInfo: { isPayPerView: true } },
    { streamInfo: '{"isPayPerView":true}' }, { streamInfo: "invalid" }, { streamInfo: "[]" }, { contentRating: "mature" },
    { address: "blocked" }, { account: { address: "blocked" } },
    { isPrivate: true }, { visibility: "unlisted" }, { _id: "12" },
  ];
  expect(swipeRooms(excluded.map((extra, i) => row(i, extra)), a => a === "blocked")).toEqual([]);
});

it("pages up and down and rejects short or horizontal drags", () => {
  expect(liveSwipeDirection(-8, -52)).toBe(1);
  expect(liveSwipeDirection(8, 52)).toBe(-1);
  expect(liveSwipeDirection(0, 40)).toBeNull();
  expect(liveSwipeDirection(84, -52)).toBeNull();
});

it("hands the next room its own picture so the swipe lands on a frame, not black", () => {
  const withCover = row(3, { thumbnail: "https://cdn.example/cover.jpg" });
  expect(swipeRooms([withCover], () => false)).toEqual([
    { streamId: withCover._id, tokenId: 3, isLive: true, poster: "https://cdn.example/cover.jpg" },
  ]);
});

it("carries on from the last live into the replays, newest first, and skips recordings that cannot play", () => {
  const first = row(1, { startedAt: "2026-12-18T18:00:00Z" });
  const replay = row(2, { status: "ENDED", startedAt: "2026-12-17T17:00:00Z", recording: { status: "ready", url: "https://cdn.example/r.mp4" } });
  const second = row(3, { startedAt: "2026-12-18T17:00:00Z" });
  const older = row(4, { status: "ENDED", startedAt: "2026-12-01T17:00:00Z", recording: { status: "ready", url: "https://cdn.example/o.mp4" } });
  const locked = row(5, { status: "ENDED", isLocked: true, recording: { status: "ready", url: "https://cdn.example/l.mp4" } });
  const pending = row(6, { status: "ENDED", recording: { status: "pending" } });
  const ids = (rows: LiveStreamEntity[]) => swipeRooms(rows, () => false).map(room => room.streamId);
  expect(ids([older, first, replay, locked, second, pending])).toEqual([first._id, second._id, replay._id, older._id]);
  expect(swipeRooms([replay, first], () => false).map(room => room.isLive)).toEqual([true, false]);
  expect(ids([replay])).toEqual([replay._id]);
});

it("stops at either end, and starts at the top from a room that is not on the list", () => {
  expect(liveSwipeNeighbour(3, 1, 1)).toBe(2);
  expect(liveSwipeNeighbour(3, 1, -1)).toBe(0);
  expect(liveSwipeNeighbour(3, 2, 1)).toBeNull();
  expect(liveSwipeNeighbour(3, 0, -1)).toBeNull();
  expect(liveSwipeNeighbour(3, -1, 1)).toBe(0);
  expect(liveSwipeNeighbour(3, -1, -1)).toBeNull();
});
