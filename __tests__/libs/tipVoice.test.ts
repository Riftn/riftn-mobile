/**
 * A live gift's line in the sender's own voice: which keys may be played, and
 * how a recording is stored before the gift is paid.
 */
import { tipVoiceKey, tipVoiceUrl, uploadTipVoice } from "../../libs/tipVoice";
import { apiClient } from "../../libs/api.client";

jest.mock("../../libs/api.client", () => ({ apiClient: { post: jest.fn() } }));

const KEY = "tip-voice/0123456789abcdef01234567-1766556000000-0123456789abcdef.m4a";
const post = apiClient.post as jest.Mock;

describe("tip voice keys", () => {
  it("turns one of our clip keys into its address", () => {
    expect(tipVoiceUrl(KEY)).toBe(`https://dehubcdn.ams3.cdn.digitaloceanspaces.com/${KEY}`);
    expect(tipVoiceUrl(KEY.replace(".m4a", ".webm"))).toContain(".webm");
  });

  it("refuses anything that is not one of our clip keys", () => {
    for (const bad of [
      undefined, null, 42, "", "https://evil.example/a.m4a", `/${KEY}`, `${KEY}?x=1`,
      "tip-voice/../secret/file.m4a", KEY.replace("tip-voice", "comment-audio"), KEY.toUpperCase(),
    ]) {
      expect(tipVoiceUrl(bad)).toBeUndefined();
      expect(tipVoiceKey(bad)).toBeUndefined();
    }
  });
});

describe("uploadTipVoice", () => {
  beforeEach(() => post.mockReset());

  it("stores the recording and answers with the key the gift is sent with", async () => {
    post.mockResolvedValue({ voice: KEY, seconds: 4 });
    await expect(uploadTipVoice({ uri: "file:///take.m4a", seconds: 4, mimeType: "audio/m4a" })).resolves.toBe(KEY);
    expect(post).toHaveBeenCalledTimes(1);
    const [path, form, options] = post.mock.calls[0];
    expect(path).toBe("/live/tip-voice");
    expect(form).toBeInstanceOf(FormData);
    expect(options).toMatchObject({ isAuthRequired: true });
  });

  it("fails when the answer is not a clip key, so the gift is not sent with it", async () => {
    post.mockResolvedValue({ voice: "https://evil.example/a.m4a" });
    await expect(uploadTipVoice({ uri: "file:///take.m4a", seconds: 4, mimeType: "audio/m4a" })).rejects.toThrow();
  });
});
