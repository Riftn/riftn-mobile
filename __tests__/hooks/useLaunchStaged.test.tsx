/** The logo waits for the fonts (a second at most) and the words, and for nothing else. */
import { act, renderHook } from "@testing-library/react-native";

let mockFontsReady = false;
let mockWordsReady = false;
let mockFontsDone: () => void;
let mockWordsDone: () => void;
let mockFonts: Promise<void>;
let mockWords: Promise<void>;

jest.mock("../../libs/launchFonts", () => ({
  get launchFonts() { return mockFonts; },
  launchFontsReady: () => mockFontsReady,
}));
jest.mock("../../i18n", () => ({
  get languageReady() { return mockWords; },
  isLanguageReady: () => mockWordsReady,
}));
jest.mock("../../libs/launchTiming", () => ({ markLaunchPhase: jest.fn() }));

import { useLaunchStaged } from "../../hooks/useLaunchStaged";

beforeEach(() => {
  jest.useFakeTimers();
  mockFontsReady = mockWordsReady = false;
  mockFonts = new Promise((resolve) => { mockFontsDone = resolve; });
  mockWords = new Promise((resolve) => { mockWordsDone = resolve; });
});
afterEach(() => jest.useRealTimers());

it("is true from the first render when everything is already in", () => {
  mockFontsReady = mockWordsReady = true;
  expect(renderHook(() => useLaunchStaged()).result.current).toBe(true);
});

it("waits for both", async () => {
  const { result } = renderHook(() => useLaunchStaged());
  await act(async () => { mockFontsDone(); });
  expect(result.current).toBe(false);
  await act(async () => { mockWordsDone(); });
  expect(result.current).toBe(true);
});

it("stops waiting for stuck fonts after a second, but never for the words", async () => {
  const { result } = renderHook(() => useLaunchStaged());
  await act(async () => { jest.advanceTimersByTime(1100); });
  expect(result.current).toBe(false);
  await act(async () => { mockWordsDone(); });
  expect(result.current).toBe(true);
});
