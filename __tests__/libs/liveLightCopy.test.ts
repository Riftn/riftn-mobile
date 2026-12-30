jest.mock("@react-native-community/netinfo", () => ({ fetch: jest.fn(async () => ({ type: "wifi", details: {} })), addEventListener: jest.fn() }));
jest.mock("../../hooks/useDataSaver", () => ({ isLiteMode: jest.fn(() => false) }));

import NetInfo from "@react-native-community/netinfo";
import { isLiteMode } from "../../hooks/useDataSaver";
import { onWeakConnection, isLightCopyUrl, lightCopyUrlFor, stallCounter, STALL_WINDOW_MS } from "../../libs/liveLightCopy";

const id = "0123456789abcdef01234567";

it("uses only a known slow Wi-Fi receive rate and rechecks it after recovery", async () => {
  for (const rxLinkSpeed of [1, 2, 3, 200, 0, -1, null, undefined]) {
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({
      type: "wifi", isConnected: true, details: { rxLinkSpeed, txLinkSpeed: 1 },
    });
    expect(await onWeakConnection()).toBe(rxLinkSpeed === 1 || rxLinkSpeed === 2);
  }
});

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

it("uses the resolved saver choice and rechecks the cellular generation after reconnect", async () => {
  const fetchState = NetInfo.fetch as jest.Mock;
  const capable = { type: "cellular", details: { cellularGeneration: "3g", isConnectionExpensive: false } };
  fetchState.mockResolvedValueOnce(capable)
    .mockResolvedValueOnce({ type: "cellular", details: { cellularGeneration: "2g" } })
    .mockResolvedValueOnce(capable);
  expect(await onWeakConnection()).toBe(false);
  expect(await onWeakConnection()).toBe(true);
  expect(await onWeakConnection()).toBe(false);
  jest.mocked(isLiteMode).mockReturnValueOnce(true);
  expect(await onWeakConnection()).toBe(true);
});
