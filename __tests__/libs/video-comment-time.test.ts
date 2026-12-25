import { commentTime } from "../../libs/video-comment-time";

describe("video comment links", () => {
  it("accepts the player clock at the start of a reply", () => {
    expect(commentTime("0:00 First shot")).toEqual({ label: "0:00", seconds: 0 });
    expect(commentTime("12:34")).toEqual({ label: "12:34", seconds: 754 });
    expect(commentTime("1:02:03 @riftn")).toEqual({ label: "1:02:03", seconds: 3723 });
  });

  it("leaves malformed values, prose, ratios and links intact", () => {
    for (const text of ["", "0:60", "1:60:12", "16:9", "0:18am", "at 0:18", "https://riftn.com/0:18"]) {
      expect(commentTime(text)).toBeNull();
    }
  });
});
