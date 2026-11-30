import { anchorFromReadSpot, countFromLine, isMarkedSpot, spotBefore, type ReadLine } from "../../libs/chatReadPosition";

describe("mark unread from here", () => {
  const lines: ReadLine[] = [
    { id: "a", mine: false, at: "2026-11-30T10:00:00.000Z" },
    { id: "b", mine: true, at: "2026-11-30T10:01:00.000Z" },
    { id: "c", mine: false, at: "2026-11-30T10:02:00.000Z" },
    { id: "d", mine: true, at: "2026-11-30T10:03:00.000Z" },
  ];

  it("opens on the picked line, even your own", () => {
    const spot = spotBefore(lines[1])!;
    expect(spot).toEqual({ messageId: "before-b", at: "2026-11-30T10:00:59.999Z" });
    expect(isMarkedSpot(spot)).toBe(true);
    expect(anchorFromReadSpot(lines, spot, false)).toEqual({ kind: "anchor", anchor: { id: "b", ids: ["b", "c", "d"], count: 3 } });
  });

  it("counts from the picked line on", () => {
    expect(countFromLine(lines, "c")).toBe(2);
    expect(countFromLine(lines, "x")).toBe(1);
  });
});
