import { liveTime, rankLive } from "../../libs/live-board";

describe("live board", () => {
  const rows = [
    { account: "a", liveLongest: 3600, liveTotal: 90_000 },
    { account: "b", liveLongest: 51_600, liveTotal: 51_600 },
  ];

  it("ranks on the longest stream or on all live time", () => {
    expect(rankLive(rows, "longest").map((r) => r.account)).toEqual(["b", "a"]);
    expect(rankLive(rows, "total").map((r) => r.account)).toEqual(["a", "b"]);
  });

  it("reads seconds as hours and minutes", () => {
    expect(liveTime(51_600)).toEqual({ h: 14, m: 20 });
    expect(liveTime(330)).toEqual({ h: 0, m: 5 });
  });
});
