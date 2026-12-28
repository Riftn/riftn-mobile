import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import {
  liveProviderOf,
  hlsUrlFor,
  isBigEvent,
  whipEndpointFor,
  whepEndpointFor,
  edgeWhipEndpointFor,
  probeIngestReachable,
  markIngestUnreachable,
  clearIngestUnreachable,
  hadRecentIngestFailure,
  isNetworkShapedError,
  withLineFloor,
  withOpusFec,
  encoderCredentials,
} from "../../libs/live-ingest";

/**
 * The provider is read off the STREAM, never off the build — a stream that
 * predates the field is Livepeer by definition. The web app mirrors this
 * module in src/lib/live-ingest.ts; the two must resolve the same streams
 * to the same URLs.
 */
describe("liveProviderOf", () => {
  it("defaults to livepeer when the stream carries no provider", () => {
    expect(liveProviderOf(null)).toBe("livepeer");
    expect(liveProviderOf({})).toBe("livepeer");
    expect(liveProviderOf({ provider: "" })).toBe("livepeer");
  });

  it("resolves mediamtx only on the exact marker", () => {
    expect(liveProviderOf({ provider: "mediamtx" })).toBe("mediamtx");
    expect(liveProviderOf({ provider: "MediaMTX" })).toBe("livepeer");
  });
});

describe("hlsUrlFor", () => {
  it("returns null without a playbackId", () => {
    expect(hlsUrlFor(null)).toBeNull();
    expect(hlsUrlFor({ provider: "mediamtx" })).toBeNull();
  });

  it("builds the Livepeer CDN ladder by default", () => {
    expect(hlsUrlFor({ playbackId: "abc123" })).toBe(
      "https://livepeercdn.studio/hls/abc123/index.m3u8"
    );
  });

  describe("for mediamtx streams", () => {
    const os = Platform.OS;
    afterEach(() => {
      (Platform as any).OS = os;
    });

    it("keeps the Opus ladder on Android, which decodes it", () => {
      (Platform as any).OS = "android";
      expect(hlsUrlFor({ provider: "mediamtx", playbackId: "abc123" })).toBe(
        "https://live.dehub.io/abc123/index.m3u8"
      );
    });

    // AVPlayer cannot play Opus in HLS at any layer; the server makes an AAC
    // copy on demand for exactly this.
    it("takes the AAC copy on iOS", () => {
      (Platform as any).OS = "ios";
      expect(hlsUrlFor({ provider: "mediamtx", playbackId: "abc123" })).toBe(
        "https://live.dehub.io/abc123-aac/index.m3u8"
      );
    });

    it("never sends a Livepeer stream to the AAC copy", () => {
      (Platform as any).OS = "ios";
      expect(hlsUrlFor({ playbackId: "abc123" })).toBe(
        "https://livepeercdn.studio/hls/abc123/index.m3u8"
      );
    });
  });
});

describe("isBigEvent", () => {
  it("is true only for an explicit event latency mode", () => {
    expect(isBigEvent({ settings: { latencyMode: "event" } })).toBe(true);
    expect(isBigEvent({ settings: { latencyMode: "normal" } })).toBe(false);
    expect(isBigEvent({ settings: {} })).toBe(false);
    expect(isBigEvent(null)).toBe(false);
  });
});

describe("whipEndpointFor", () => {
  it("returns null for Livepeer streams (caller uses its own default)", () => {
    expect(whipEndpointFor({ playbackId: "abc", streamKey: "key" })).toBeNull();
  });

  it("returns null for a mediamtx stream missing its playbackId", () => {
    expect(whipEndpointFor({ provider: "mediamtx", streamKey: "key" })).toBeNull();
  });

  it("names the broadcast by playbackId and carries the key as a credential", () => {
    expect(
      whipEndpointFor({ provider: "mediamtx", playbackId: "abc", streamKey: "s3cret" })
    ).toEqual({
      url: "https://live.dehub.io/abc/publish",
      token: "dehub:s3cret",
    });
  });
});

/**
 * The relayed signaling path, for phones the direct WHIP never reaches. Same
 * addressing as the direct endpoint — playbackId in the path, key as a
 * credential — but pointed at the Cloudflare-proxied api.dehub.io edge. The
 * web app mirrors this in src/lib/live-ingest.ts.
 */
describe("edgeWhipEndpointFor", () => {
  it("returns null for Livepeer streams (there is nothing to relay)", () => {
    expect(edgeWhipEndpointFor({ playbackId: "abc", streamKey: "key" })).toBeNull();
  });

  it("returns null for a mediamtx stream missing its playbackId", () => {
    expect(edgeWhipEndpointFor({ provider: "mediamtx", streamKey: "key" })).toBeNull();
  });

  it("signs over the api.dehub.io edge and carries the key as a credential", () => {
    expect(
      edgeWhipEndpointFor({ provider: "mediamtx", playbackId: "abc", streamKey: "s3cret" })
    ).toEqual({
      url: "https://api.dehub.io/live-edge/abc/publish",
      token: "dehub:s3cret",
    });
  });
});

/**
 * Any HTTP response proves the network path — the ingest's root answers with
 * an error status, and that is still proof. Only a network failure or the
 * probe's own timeout means the host is unreachable.
 */
describe("probeIngestReachable", () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it("is reachable on any response, error status included", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404 });
    await expect(probeIngestReachable()).resolves.toBe(true);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://live.dehub.io/",
      expect.objectContaining({ method: "GET", cache: "no-store" })
    );
  });

  it("is unreachable on a network error", async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError("Network request failed"));
    await expect(probeIngestReachable()).resolves.toBe(false);
  });

  it("gives up after its own timeout instead of hanging", async () => {
    jest.useFakeTimers();
    // A fetch that only settles when its abort signal fires — the shape of a
    // null-routed host, where packets vanish and nothing ever answers.
    global.fetch = jest.fn(
      (_url: any, init: any) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () =>
            reject(new Error("Aborted"))
          );
        })
    ) as any;
    const probe = probeIngestReachable(4000);
    jest.advanceTimersByTime(4001);
    await expect(probe).resolves.toBe(false);
  });
});

/**
 * A passing probe is one small GET, and the DPI-throttled carriers it exists
 * for pass one intermittently while never carrying the WHIP POST — so the
 * phone's own last direct connect must be able to outvote the probe. The
 * marker's lifecycle (set on a network-shaped direct failure, cleared by a
 * real direct connect, expired on its own) is the contract the mint relies on.
 */
describe("ingest failure memory", () => {
  const KEY = "dehub.ingest.unreachable-at";

  beforeEach(async () => {
    await AsyncStorage.removeItem(KEY);
  });

  it("starts with nothing to report", async () => {
    await expect(hadRecentIngestFailure()).resolves.toBe(false);
  });

  it("remembers a marked failure", async () => {
    await markIngestUnreachable();
    await expect(hadRecentIngestFailure()).resolves.toBe(true);
  });

  it("forgets once a successful direct connect clears it", async () => {
    await markIngestUnreachable();
    await clearIngestUnreachable();
    await expect(hadRecentIngestFailure()).resolves.toBe(false);
  });

  it("expires on its own, so one bad network cannot exile a phone forever", async () => {
    await AsyncStorage.setItem(KEY, String(Date.now() - 25 * 3600 * 1000));
    await expect(hadRecentIngestFailure()).resolves.toBe(false);
  });

  it("treats garbage in the slot as no marker", async () => {
    await AsyncStorage.setItem(KEY, "not-a-timestamp");
    await expect(hadRecentIngestFailure()).resolves.toBe(false);
  });
});

describe("isNetworkShapedError", () => {
  it("recognises the shapes that mean the network ate the request", () => {
    expect(isNetworkShapedError(new TypeError("Network request failed"))).toBe(true);
    expect(isNetworkShapedError({ name: "AbortError" })).toBe(true);
    expect(isNetworkShapedError({ name: "TimeoutError" })).toBe(true);
  });

  it("leaves real server answers and camera errors alone", () => {
    expect(isNetworkShapedError(new Error("WHIP offer failed: 401"))).toBe(false);
    expect(isNetworkShapedError({ name: "NotAllowedError" })).toBe(false);
    expect(isNetworkShapedError(null)).toBe(false);
  });
});

/**
 * The media leg's relay, asked for once and cached for the session. An
 * unconfigured backend answers an empty list and the caller skips the relay
 * entirely; only a network failure resets the cache so the next attempt can
 * retry. The promise lives at module scope, so each test reloads the module
 * for a clean slate. The web app mirrors this in src/lib/live-ingest.ts.
 */
describe("fetchTurnServers", () => {
  const realFetch = global.fetch;
  const ICE = [
    { urls: "stun:stun.dehub.io:3478" },
    {
      urls: ["turn:turn.dehub.io:3478?transport=udp"],
      username: "1699999999:dehub",
      credential: "hmac-blob",
    },
  ];

  beforeEach(() => {
    jest.resetModules();
  });

  afterEach(() => {
    global.fetch = realFetch;
  });

  it("returns the relay servers the API hands back", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ iceServers: ICE }) });
    const { fetchTurnServers } = require("../../libs/live-ingest");
    await expect(fetchTurnServers()).resolves.toEqual(ICE);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.dehub.io/api/live/turn-credentials",
      expect.objectContaining({ signal: expect.anything() })
    );
  });

  it("asks once and caches the answer for the session", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ iceServers: ICE }) });
    const { fetchTurnServers } = require("../../libs/live-ingest");
    const first = await fetchTurnServers();
    const second = await fetchTurnServers();
    expect(second).toBe(first);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("treats an unconfigured backend (no iceServers) as no relay", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    const { fetchTurnServers } = require("../../libs/live-ingest");
    await expect(fetchTurnServers()).resolves.toEqual([]);
  });

  it("returns no relay on a non-OK response", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    const { fetchTurnServers } = require("../../libs/live-ingest");
    await expect(fetchTurnServers()).resolves.toEqual([]);
  });

  it("returns no relay on a network error, then retries on the next call", async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ iceServers: ICE }) });
    const { fetchTurnServers } = require("../../libs/live-ingest");
    await expect(fetchTurnServers()).resolves.toEqual([]);
    // The failed lookup reset the cache, so the media leg can be retried.
    await expect(fetchTurnServers()).resolves.toEqual(ICE);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});

/**
 * The Opus fmtp munge: FEC and stereo are added to every opus payload, other
 * codecs are untouched, existing values are never overwritten, and CRLF
 * survives — a WHIP server rejects an offer whose line endings changed.
 */
describe("withOpusFec", () => {
  const sdp =
    "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111 63\r\n" +
    "a=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=0\r\n" +
    "a=rtpmap:63 red/48000/2\r\na=fmtp:63 111/111\r\n" +
    "m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\na=fmtp:96 profile-level-id=42e01f\r\n";

  it("adds stereo and bitrate to the opus line and keeps an existing fec value", () => {
    const out = withOpusFec(sdp);
    expect(out).toContain(
      "a=fmtp:111 minptime=10;useinbandfec=0;stereo=1;sprop-stereo=1;maxaveragebitrate=128000\r\n"
    );
  });

  it("leaves other codecs alone", () => {
    const out = withOpusFec(sdp);
    expect(out).toContain("a=fmtp:63 111/111\r\n");
    expect(out).toContain("a=fmtp:96 profile-level-id=42e01f\r\n");
  });

  it("returns an sdp without opus unchanged", () => {
    const none = "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\n";
    expect(withOpusFec(none)).toBe(none);
  });
});

/**
 * Watching over WebRTC. The endpoint keeps the protocol's own name — unlike
 * the publish path, which is served as /publish because on-device filters
 * forge 403s on URLs containing /whip — and only the self-hosted ingest has
 * one: a Livepeer stream keeps the HLS ladder its CDN transcodes to AAC.
 */
describe("whepEndpointFor", () => {
  it("addresses a self-hosted stream by its public playbackId", () => {
    expect(whepEndpointFor({ provider: "mediamtx", playbackId: "abc123" })).toBe(
      "https://live.dehub.io/abc123/whep",
    );
  });

  it("answers null for a Livepeer stream, which plays HLS", () => {
    expect(whepEndpointFor({ provider: "livepeer", playbackId: "abc123" })).toBeNull();
    expect(whepEndpointFor({ playbackId: "abc123" })).toBeNull();
  });

  it("answers null without a playbackId", () => {
    expect(whepEndpointFor({ provider: "mediamtx" })).toBeNull();
    expect(whepEndpointFor(null)).toBeNull();
  });
});

/**
 * OBS has one Server box and one Stream Key box and joins them with a slash.
 * The self-hosted ingest keeps its credentials in the query string, so the
 * whole URL as the Server would publish to `...?user=dehub&pass=<key>/<key>` —
 * the key inside the password. Confirmed against the live publish gate on
 * 2026-09-16, which logged exactly that.
 */
describe("encoderCredentials", () => {
  const KEY = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718";
  const PLAYBACK = "2990f3b7a1a4627ae7bf3455";

  it('splits scheduled Livepeer credentials without duplicating the embedded key', () => {
    for (const host of ['livepeer.studio', 'rtmp.livepeer.com']) {
      const pair = encoderCredentials(`rtmp://${host}/live/${KEY}`, KEY);
      expect(pair).toEqual({ server: 'rtmp://rtmp.livepeer.com/live', key: KEY });
    }
  });

  it("splits a self-hosted URL at the host so the key never reaches the password", () => {
    const url = `rtmp://live.dehub.io/${PLAYBACK}-rtmp?user=dehub&pass=${KEY}`;
    const { server, key } = encoderCredentials(url, KEY);
    expect(server).toBe("rtmp://live.dehub.io");
    expect(key).toBe(`${PLAYBACK}-rtmp?user=dehub&pass=${KEY}`);
    expect(`${server}/${key}`).toBe(url);
    expect(`${server}/${key}`).not.toContain(`${KEY}/${KEY}`);
  });

  it("leaves a Livepeer URL alone — no query, nothing hiding in it", () => {
    expect(encoderCredentials("rtmp://rtmp.livepeer.com/live", KEY)).toEqual({
      server: "rtmp://rtmp.livepeer.com/live",
      key: KEY,
    });
  });

  it("survives an ingest URL that has not arrived yet", () => {
    expect(encoderCredentials(null, KEY)).toEqual({ server: null, key: KEY });
    expect(encoderCredentials("", null)).toEqual({ server: null, key: null });
  });
});

describe("rtmpPublishUrlFor", () => {
  const { rtmpPublishUrlFor } = require("../../libs/live-ingest");

  it("puts a self-hosted stream on its -rtmp path with the key as credentials", () => {
    expect(rtmpPublishUrlFor({ provider: "mediamtx", playbackId: "abc123", streamKey: "k3y" }))
      .toBe("rtmp://live.dehub.io/abc123-rtmp?user=dehub&pass=k3y");
  });

  it("names a Livepeer stream by its key", () => {
    expect(rtmpPublishUrlFor({ provider: "livepeer", playbackId: "p", streamKey: "k3y" }))
      .toBe("rtmp://rtmp.livepeer.com/live/k3y");
  });

  it("needs a key, and a playbackId for the self-hosted ingest", () => {
    expect(rtmpPublishUrlFor({ provider: "mediamtx", playbackId: "abc" })).toBeNull();
    expect(rtmpPublishUrlFor({ provider: "mediamtx", streamKey: "k" })).toBeNull();
    expect(rtmpPublishUrlFor(null)).toBeNull();
  });
});

describe("withLineFloor", () => {
  const sdp = [
    "m=audio 9 UDP/TLS/RTP/SAVPF 111", "a=rtpmap:111 opus/48000/2", "a=fmtp:111 minptime=10",
    "m=video 9 UDP/TLS/RTP/SAVPF 96 102", "a=rtpmap:96 VP8/90000", "a=rtpmap:102 H264/90000", "a=fmtp:102 packetization-mode=1", "",
  ].join("\r\n");

  it("gives every picture codec a floor and leaves sound alone", () => {
    const lines = withLineFloor(sdp).split("\r\n");
    expect(lines).toContain("a=fmtp:102 packetization-mode=1;x-google-min-bitrate=400");
    expect(lines).toContain("a=fmtp:96 x-google-min-bitrate=400");
    expect(lines).toContain("a=fmtp:111 minptime=10");
  });
});
