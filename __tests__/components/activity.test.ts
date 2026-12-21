import { rankActivity, type Extra } from "../../components/Stories/activity";

it("keeps upcoming rooms first and newest confirmed activity ahead of events and the official post", () => {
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
  expect(result.map(item => item.id)).toEqual(["first", "later", "show", "video", "new", "old", "soon", "official"]);
});
