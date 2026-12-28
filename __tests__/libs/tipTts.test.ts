/**
 * The sanitiser in front of tip-to-speech.
 *
 * These assertions are deliberately the same as dehubweb's
 * src/test/tip-tts.test.ts. Both platforms read the SAME `streamer.tip`
 * broadcast, so a message one of them trims and the other does not is one the
 * room hears differently depending on what they are watching on.
 */
import * as Speech from "expo-speech";
import i18n from "i18next";
import {
  sanitiseTtsText,
  createHostTipReader,
  speakTipMessage,
  setTipTtsEnabled,
  stopTipTts,
  tipVoiceLang,
  MAX_TTS_CHARS,
} from "../../libs/tipTts";

jest.mock("expo-speech", () => ({
  speak: jest.fn((_text: string, opts: { onDone?: () => void }) => opts.onDone?.()),
  stop: jest.fn(() => Promise.resolve()),
  getAvailableVoicesAsync: jest.fn(() =>
    Promise.resolve([
      { identifier: "en-us-x-iol-local", language: "en-US", quality: "Enhanced" },
      { identifier: "ru-ru-x-ruf-local", language: "ru-RU", quality: "Default" },
    ])
  ),
  VoiceQuality: { Enhanced: "Enhanced" },
}), { virtual: true });

// A stand-in for the clip player: it reports playing, then the end, unless
// the test says the clip will not load.
const mockClips: { url: string; removed: boolean }[] = [];
const mockClipState = { loads: true };
jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn((source: { uri: string }) => {
    const clip = { url: source.uri, removed: false };
    mockClips.push(clip);
    let listener: ((status: { playing?: boolean; didJustFinish?: boolean }) => void) | undefined;
    return {
      addListener: (_event: string, fn: typeof listener) => { listener = fn; return { remove: () => { listener = undefined; } }; },
      play: () => {
        if (!mockClipState.loads) throw new Error("unsupported");
        listener?.({ playing: true });
        listener?.({ didJustFinish: true });
      },
      pause: () => undefined,
      remove: () => { clip.removed = true; },
    };
  }),
}), { virtual: true });

const flush = () => new Promise((r) => setTimeout(r, 0));
const CLIP = "tip-voice/0123456789abcdef01234567-1766556000000-0123456789abcdef.m4a";

describe("sanitiseTtsText", () => {
  it("keeps an ordinary message intact", () => {
    expect(sanitiseTtsText("Big papa says hello, stream!")).toBe(
      "Big papa says hello, stream!"
    );
  });

  it("drops links rather than spelling them out", () => {
    expect(sanitiseTtsText("check https://dehub.io/app now")).toBe("check now");
  });

  it("collapses punctuation spam that would stall the synthesiser", () => {
    expect(sanitiseTtsText("hello!!!!!!!!!! there")).toBe("hello! there");
  });

  it("strips control characters", () => {
    const withControls =
      "hi" + String.fromCharCode(7) + String.fromCharCode(0) + "there";
    expect(sanitiseTtsText(withControls)).toBe("hi there");
  });

  it("caps length so one tip cannot hold the stream audio", () => {
    expect(sanitiseTtsText("word ".repeat(200)).length).toBeLessThanOrEqual(
      MAX_TTS_CHARS
    );
  });

  it("returns empty for nothing worth speaking", () => {
    expect(sanitiseTtsText("")).toBe("");
    expect(sanitiseTtsText(null)).toBe("");
    expect(sanitiseTtsText(undefined)).toBe("");
    expect(sanitiseTtsText("https://example.com")).toBe("");
    expect(sanitiseTtsText("   ")).toBe("");
  });

  it("keeps letters from non-Latin scripts", () => {
    expect(sanitiseTtsText("привет мир")).toBe("привет мир");
  });
});

describe("tipVoiceLang", () => {
  it("reads Latin text in a Latin-script viewer language", () => {
    expect(tipVoiceLang("hola amigos", "es")).toBe("es");
  });

  it("reads Latin text in English for a non-Latin viewer", () => {
    expect(tipVoiceLang("hello stream", "ru")).toBe("en");
  });

  it("follows the script of the message", () => {
    expect(tipVoiceLang("привет", "en")).toBe("ru");
    expect(tipVoiceLang("привіт", "uk")).toBe("uk");
    expect(tipVoiceLang("こんにちは", "en")).toBe("ja");
  });
});

describe("speakTipMessage", () => {
  const speak = Speech.speak as jest.Mock;
  beforeEach(() => {
    speak.mockClear();
    mockClips.length = 0;
    mockClipState.loads = true;
    setTipTtsEnabled(true);
    (i18n as { language?: string }).language = "en";
  });

  it("reads a sanitised line in the phone's own voice", async () => {
    speakTipMessage("say  this   out loud");
    await flush();
    await flush();
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe("say this out loud");
    expect(speak.mock.calls[0][1]).toMatchObject({ language: "en", voice: "en-us-x-iol-local" });
  });

  it("does not queue a gift with no message", async () => {
    speakTipMessage(undefined);
    speakTipMessage("https://only-a-link.example");
    await flush();
    expect(speak).not.toHaveBeenCalled();
  });

  it("says nothing while readings are switched off", async () => {
    setTipTtsEnabled(false);
    speakTipMessage("should stay quiet");
    await flush();
    expect(speak).not.toHaveBeenCalled();
  });

  it("cuts the reading and drops the next one when the viewer leaves the live", async () => {
    speak.mockImplementationOnce(() => undefined);
    speakTipMessage("still reading");
    speakTipMessage("waiting its turn");
    await flush();
    expect(speak).toHaveBeenCalledTimes(1);
    stopTipTts();
    await flush();
    expect(Speech.stop).toHaveBeenCalled();
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it("reads a paid tip once on a host even when the background player is muted", async () => {
    setTipTtsEnabled(false);
    const host = createHostTipReader();
    host.confirmed({ message: "no payment" });
    host.confirmed({ paidAmount: 0, message: "zero" });
    host.confirmed({ paidAmount: Infinity, message: "invalid" });
    host.confirmed({ paidAmount: 1, message: "https://example.com" });
    host.confirmed({ paidAmount: "42", transactionHash: "0xABC", message: "Hi https://example.com Mike" });
    host.confirmed({ paidAmount: 42, transactionHash: "0xabc", message: "duplicate" });
    await flush();
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe("Hi Mike");
    host.stop();
  });

  it("plays the sender's own recording in place of the reading", async () => {
    speakTipMessage("typed as well", CLIP);
    await flush();
    await flush();
    expect(mockClips).toHaveLength(1);
    expect(mockClips[0].url).toBe(`https://dehubcdn.ams3.cdn.digitaloceanspaces.com/${CLIP}`);
    expect(mockClips[0].removed).toBe(true);
    expect(speak).not.toHaveBeenCalled();
  });

  it("plays a recording that came with no typed line", async () => {
    speakTipMessage(undefined, CLIP);
    await flush();
    expect(mockClips).toHaveLength(1);
    expect(speak).not.toHaveBeenCalled();
  });

  it("reads the typed line when the recording will not play", async () => {
    mockClipState.loads = false;
    speakTipMessage("read me instead", CLIP);
    await flush();
    await flush();
    await flush();
    expect(mockClips).toHaveLength(1);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe("read me instead");
  });

  it("never plays a recording from anywhere but our own clip store", async () => {
    speakTipMessage(undefined, "https://evil.example/clip.m4a");
    speakTipMessage(undefined, "tip-voice/../../other/file.m4a");
    await flush();
    expect(mockClips).toHaveLength(0);
    expect(speak).not.toHaveBeenCalled();
  });

  it("keeps a recording quiet while readings are switched off", async () => {
    setTipTtsEnabled(false);
    speakTipMessage("quiet", CLIP);
    await flush();
    expect(mockClips).toHaveLength(0);
  });

  it("plays a paid gift's recording once on a host", async () => {
    setTipTtsEnabled(false);
    const host = createHostTipReader();
    host.confirmed({ paidAmount: 0, voice: CLIP });
    host.confirmed({ paidAmount: 500, transactionHash: "0xdef", voice: CLIP });
    host.confirmed({ paidAmount: 500, transactionHash: "0xDEF", voice: CLIP });
    await flush();
    expect(mockClips).toHaveLength(1);
    expect(speak).not.toHaveBeenCalled();
    host.stop();
  });

  it("drops queued tips and the line waiting for a voice on host exit", async () => {
    const host = createHostTipReader();
    host.confirmed({ paidAmount: 1, message: "first" });
    host.confirmed({ paidAmount: 2, message: "second" });
    host.stop();
    await flush();
    expect(speak).not.toHaveBeenCalled();
  });
});
