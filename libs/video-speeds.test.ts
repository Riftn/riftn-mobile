jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) }));
jest.mock("react-native", () => ({ Platform: { OS: "android" } }));

import { Platform } from "react-native";
import { nextPlaybackRate, withFastRates } from "./video-preferences";

const setOS = (os: string) => { (Platform as { OS: string }).OS = os; };

describe("player speeds", () => {
  it("steps past 2x to 3x and 4x, then wraps", () => {
    setOS("android");
    expect(nextPlaybackRate([1, 1.5, 2], 2)).toBe(3);
    expect(nextPlaybackRate([1, 1.5, 2], 3)).toBe(4);
    expect(nextPlaybackRate([1, 1.5, 2], 4)).toBe(1);
  });

  it("keeps iPhone on its old ladder", () => {
    setOS("ios");
    expect(withFastRates([1, 1.5, 2])).toEqual([1, 1.5, 2]);
    expect(nextPlaybackRate([1, 1.5, 2], 2)).toBe(1);
  });
});
