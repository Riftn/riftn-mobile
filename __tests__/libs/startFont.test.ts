/** A launch font starts loading before startFont returns, or takes expo-font's own way. */
const mockNative = { getLoadedFonts: jest.fn((): string[] => []), loadAsync: jest.fn((..._args: string[]) => Promise.resolve()) };
const mockLoadAsync = jest.fn((..._args: unknown[]) => Promise.resolve());
let mockAsset: { localUri: string | null; uri: string };

jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => mockNative }));
jest.mock("expo-font", () => ({ loadAsync: (...args: unknown[]) => mockLoadAsync(...args) }));
jest.mock("expo-asset", () => ({ Asset: { fromModule: () => mockAsset } }));

import { startFont } from "../../libs/startFont";

beforeEach(() => {
  jest.clearAllMocks();
  mockNative.getLoadedFonts.mockReturnValue([]);
  mockAsset = { localUri: "file:///data/update/abc.ttf", uri: "https://updates/abc.ttf" };
});

it("hands a file on the phone straight to it, in the same turn", () => {
  void startFont("Manrope_400Regular", 1);
  expect(mockNative.loadAsync).toHaveBeenCalledWith("Manrope_400Regular", "file:///data/update/abc.ttf");
  expect(mockLoadAsync).not.toHaveBeenCalled();
});

it("uses the store build's own file on iPhone", () => {
  mockAsset = { localUri: null, uri: "file:///app/assets/Manrope.ttf" };
  void startFont("Manrope_400Regular", 1);
  expect(mockNative.loadAsync).toHaveBeenCalledWith("Manrope_400Regular", "file:///app/assets/Manrope.ttf");
});

it.each(["file:///android_res/raw/manrope.ttf", "manrope_400regular", "https://updates/abc.ttf"])(
  "leaves %s to expo-font, which unpacks or fetches it first",
  (uri) => {
    mockAsset = { localUri: null, uri };
    void startFont("Manrope_400Regular", 1);
    expect(mockNative.loadAsync).not.toHaveBeenCalled();
    expect(mockLoadAsync).toHaveBeenCalledWith("Manrope_400Regular", 1);
  },
);

it("does not register a font twice", async () => {
  mockNative.getLoadedFonts.mockReturnValue(["Manrope_400Regular"]);
  await startFont("Manrope_400Regular", 1);
  expect(mockNative.loadAsync).not.toHaveBeenCalled();
  expect(mockLoadAsync).not.toHaveBeenCalled();
});

it("falls back when the phone refuses the file", async () => {
  mockNative.loadAsync.mockRejectedValueOnce(new Error("no such file"));
  await startFont("Manrope_400Regular", 1);
  expect(mockLoadAsync).toHaveBeenCalledWith("Manrope_400Regular", 1);
});
