import { activeDays, bestDay, busiestHour, hasPicture, kindMultiples, monthDays, monthRange, peakIndexes, shiftMonth, faceSize, swingMarks, wallOrder, timesText, weekdayInsight, weekdayOf } from "../../libs/earnings-insights";

const days = (from: string, values: number[]) => values.map((value, i) => {
  const d = new Date(`${from}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + i);
  return { date: d.toISOString().slice(0, 10), value };
});

describe("earnings insights", () => {
  it("pins the highest days that have a post and keeps the pictures apart", () => {
    const values = [0, 9, 8, 0, 0, 5, 0, 0, 0, 7, 0];
    expect(peakIndexes(values, () => true)).toEqual([1, 5, 9]);
    expect(peakIndexes(values, (i) => i !== 9)).toEqual([1, 5]);
    expect(peakIndexes([0, 0], () => true)).toEqual([]);
  });

  it("names the best day, and none when nothing came in", () => {
    expect(bestDay(days("2026-12-01", [1, 5, 2]))?.date).toBe("2026-12-02");
    expect(bestDay(days("2026-12-01", [0, 0]))).toBeNull();
  });

  it("only calls a weekday best with two full weeks behind it", () => {
    const week = [1, 1, 1, 1, 1, 4, 4]; // 2026-12-07 is a Monday
    expect(weekdayOf("2026-12-07")).toBe(0);
    expect(weekdayInsight(days("2026-12-07", week))).toBeNull();
    expect(weekdayInsight(days("2026-12-07", [...week, ...week]))?.best).toBe("weekend");
    expect(weekdayInsight(days("2026-12-07", [1, 9, 1, 1, 1, 1, 1, 1, 9, 1, 1, 1, 1, 1]))?.best).toBe(1);
    expect(weekdayInsight(days("2026-12-07", new Array(14).fill(3)))).toBeNull();
  });

  it("does not name a best weekday from a handful of paid days", () => {
    expect(weekdayInsight(days("2026-12-01", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 100, 0, 0, 0, 545, 1]))).toBeNull();
  });

  it("finds the busiest hour once there is enough to judge by", () => {
    const hours = new Array(24).fill(0);
    hours[20] = 6;
    expect(busiestHour(hours, 5)).toMatchObject({ hour: 20, hot: 6 });
    expect(busiestHour(hours, 20)).toBeNull();
    expect(busiestHour(undefined, 1)).toBeNull();
  });

  it("moves between months and never asks for days ahead", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthDays("2028-02")).toHaveLength(29);
    expect(monthRange("2026-12", "2026-12-23")).toEqual({ from: "2026-12-01", to: "2026-12-23" });
    expect(monthRange("2026-11", "2026-12-23")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("counts active days and the longest run", () => {
    expect(activeDays(days("2026-12-01", [1, 0, 1, 1, 0]))).toEqual({ active: 3, streak: 2 });
  });

  it("keeps text posts out of the picture spots", () => {
    expect(hasPicture("feed-images")).toBe(true);
    expect(hasPicture("video")).toBe(true);
    expect(hasPicture("feed-simple")).toBe(false);
    expect(hasPicture(undefined)).toBe(false);
  });
});

describe("spikes, dips and what works", () => {
  const flat = (n: number, v: number) => new Array<number>(n).fill(v);

  it("marks a spike and a dip, and never calls today a dip", () => {
    const values = [...flat(10, 10), 1, ...flat(9, 10), 40, ...flat(8, 10), 0];
    const { marks, usual } = swingMarks(values);
    expect(marks.map((m) => [m.index, m.up])).toEqual([[10, false], [20, true]]);
    expect(marks[1].pct).toBeGreaterThan(200);
    expect(usual).toEqual([10, 10]);
  });

  it("marks a quiet week once, and shades no range that starts at nothing", () => {
    const { marks, usual } = swingMarks([...flat(12, 10), ...flat(8, 0), ...flat(6, 10), 60, ...flat(4, 10)]);
    expect(marks.filter((m) => !m.up)).toHaveLength(1);
    expect(usual).toBeNull();
  });

  it("marks nothing on a short, quiet or steady graph", () => {
    expect(swingMarks([...flat(8, 10), 90]).marks).toEqual([]);
    expect(swingMarks([...flat(20, 0), 5, 0]).marks).toEqual([]);
    expect(swingMarks(flat(30, 7))).toEqual({ marks: [], usual: null });
  });

  it("has no dips for somebody paid now and then", () => {
    const values = Array.from({ length: 30 }, (_, i) => (i % 3 ? 0 : 10));
    expect(swingMarks(values).marks.every((m) => m.up)).toBe(true);
  });

  it("compares kinds with photos, or with the weakest when there are none", () => {
    expect(kindMultiples([{ kind: "photo", value: 10 }, { kind: "video", value: 31 }, { kind: "music", value: 0 }])).toEqual({
      base: "photo",
      rows: [{ kind: "video", times: 3.1, share: 1 }, { kind: "photo", times: 1, share: 10 / 31 }, { kind: "music", times: 0, share: 0 }],
    });
    expect(kindMultiples([{ kind: "live", value: 8 }, { kind: "text", value: 2 }])?.base).toBe("text");
    expect(kindMultiples([{ kind: "live", value: 8 }])).toBeNull();
  });

  it("writes a percent as times", () => {
    expect([212, 100, 1900, 99999].map(timesText)).toEqual(["3.1x", "2x", "20x", "99x+"]);
  });

  it("sizes a face by its share of the top amount and puts the top one between the next two", () => {
    expect([100, 25, 0].map((n) => faceSize(n, 100))).toEqual([104, 72, 40]);
    expect(faceSize(0, 0)).toBe(40);
    expect(wallOrder([1, 2, 3, 4])).toEqual([2, 1, 3, 4]);
    expect(wallOrder([1])).toEqual([1]);
  });
});
