import { BASE_DM_VOICE_SECONDS, BASE_VOICE_REPLY_SECONDS, dmVoiceSeconds, voiceReplySeconds } from "../../libs/voice-reply-limit";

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

it("lets a private message run a minute until the server says more", () => {
  expect(dmVoiceSeconds({})).toBe(BASE_DM_VOICE_SECONDS);
  expect(dmVoiceSeconds({ dmVoiceSeconds: 120 })).toBe(120);
});
