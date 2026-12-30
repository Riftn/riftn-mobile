import { readLiveCaption } from "../../libs/live-captions";

const line = { streamId: "live", language: "tr", id: "1", text: " Merhaba ", final: true };

describe("subtitles over a live", () => {
  it("takes its own live and language", () => {
    expect(readLiveCaption(line, "live", "tr")).toEqual({ id: "1", text: "Merhaba", final: true });
  });
  it("leaves out anything else", () => {
    expect(readLiveCaption(line, "other", "tr")).toBeNull();
    expect(readLiveCaption(line, "live", "es")).toBeNull();
    expect(readLiveCaption({ ...line, text: " " }, "live", "tr")).toBeNull();
    expect(readLiveCaption(null, "live", "tr")).toBeNull();
  });
});
