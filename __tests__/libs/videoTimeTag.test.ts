import { formatVideoTime, tagVideoTime } from "../../libs/videoTimeTag";

describe("video time tag", () => {
  it("writes the time the way comment links read it", () => {
    expect(formatVideoTime(0)).toBe("0:00");
    expect(formatVideoTime(12.9)).toBe("0:12");
    expect(formatVideoTime(754)).toBe("12:34");
    expect(formatVideoTime(3723)).toBe("1:02:03");
    expect(formatVideoTime(NaN)).toBe("0:00");
  });

  it("ignores times that are not real", () => {
    expect(() => tagVideoTime("1", -1)).not.toThrow();
    expect(() => tagVideoTime("1", Infinity)).not.toThrow();
  });
});
