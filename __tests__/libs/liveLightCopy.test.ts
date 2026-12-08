jest.mock("@react-native-community/netinfo", () => ({ fetch: jest.fn(async () => ({ type: "wifi", details: {} })), addEventListener: jest.fn() }));
jest.mock("../../hooks/useDataSaver", () => ({ isLiteMode: () => false }));

import { isLightCopyUrl, lightCopyUrlFor, stallCounter, STALL_WINDOW_MS } from "../../libs/liveLightCopy";

const id = "0123456789abcdef01234567";

describe("the light copy of a live", () => {
  it("sits beside the original and the AAC copy on the same host", () => {
    expect(lightCopyUrlFor(`https://live.example/${id}/index.m3u8`)).toBe(`https://live.example/${id}-lo/index.m3u8`);
    expect(lightCopyUrlFor(`https://live.example/${id}-aac/index.m3u8`)).toBe(`https://live.example/${id}-lo/index.m3u8`);
    expect(lightCopyUrlFor(`https://live.example/${id}-lo/index.m3u8`)).toBe(`https://live.example/${id}-lo/index.m3u8`);
  });

  it("is only made of a real stream shape", () => {
    expect(lightCopyUrlFor("https://livepeercdn.studio/hls/abc/index.m3u8")).toBeNull();
    expect(lightCopyUrlFor(null)).toBeNull();
    expect(isLightCopyUrl(`https://live.example/${id}/index.m3u8`)).toBe(false);
  });

  it("is asked for after two stalls within 30 seconds, not two far apart", () => {
    let now = 0;
    const counter = stallCounter(() => now);
    expect(counter.note()).toBe(false);
    now += STALL_WINDOW_MS + 1;
    expect(counter.note()).toBe(false);
    now += 5_000;
    expect(counter.note()).toBe(true);
  });
});
