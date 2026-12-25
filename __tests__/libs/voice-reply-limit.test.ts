import { BASE_VOICE_REPLY_SECONDS, voiceReplySeconds } from "../../libs/voice-reply-limit";

describe("voiceReplySeconds", () => {
  it("takes the server's number for the badge", () => {
    expect(voiceReplySeconds({ voiceReplySeconds: 300 })).toBe(300);
    expect(voiceReplySeconds({ voiceReplySeconds: 30 })).toBe(30);
  });

  it("keeps the short limit when the server sends none, or nonsense", () => {
    expect(voiceReplySeconds(null)).toBe(BASE_VOICE_REPLY_SECONDS);
    expect(voiceReplySeconds({})).toBe(BASE_VOICE_REPLY_SECONDS);
    expect(voiceReplySeconds({ voiceReplySeconds: 0 })).toBe(BASE_VOICE_REPLY_SECONDS);
  });
});
