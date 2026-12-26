import { elapsed, rankActivity, timeLeft, type Extra } from "../../components/Stories/activity";

it("puts whatever is closest to now first, whatever its kind", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  const row = (kind: Extra["kind"], id: string, offset: number): Extra => ({
    kind, id, wallet: "host", name: "Host", at: new Date(now + offset).toISOString(), open: () => undefined,
  });
  const result = rankActivity([
    row("post", "official", -1), row("mint", "old", -8), row("event", "past", -1),
    row("replay", "video", -20), row("scheduledStage", "later", 4), row("scheduledLive", "show", 1),
    row("scheduledStage", "first", 2), row("event", "soon", 6), row("mint", "new", -2),
    row("mint", "old", -12), row("scheduledLive", "started", 0),
  ], now);
  expect(result.map(item => item.id)).toEqual(["official", "show", "first", "new", "later", "soon", "old", "video"]);
});

it("counts down and looks back in one short unit", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  const inMin = (m: number) => timeLeft(new Date(now + m * 60000).toISOString(), now);
  expect([2900, 1501, 1450, 1439, 84, 59, 0.5, -3].map(inMin)).toEqual(["2d", "1d", "24h", "23h", "1h", "59m", "30s", "0s"]);
  const clock = jest.spyOn(Date, "now").mockReturnValue(now);
  const ago = (m: number) => elapsed(new Date(now - m * 60000).toISOString());
  expect([0, 59, 60, 1440, 10080, 43200].map(ago)).toEqual(["1m ago", "59m ago", "1h ago", "1d ago", "1w ago", "1mo ago"]);
  clock.mockRestore();
});

it("lets a replay go a day after its live ended, and keeps older mints", () => {
  const now = Date.parse("2026-01-03T12:00:00Z");
  const row = (kind: Extra["kind"], id: string, hoursAgo: number): Extra => ({
    kind, id, wallet: "host", name: "Host", at: new Date(now - hoursAgo * 3_600_000).toISOString(), open: () => undefined,
  });
  const result = rankActivity([row("replay", "today", 23), row("replay", "older", 25), row("mint", "mint", 48)], now);
  expect(result.map(item => item.id)).toEqual(["today", "mint"]);
});
