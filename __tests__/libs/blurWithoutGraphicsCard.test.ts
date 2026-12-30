const mockCopyOut = jest.fn();
const mockMake = jest.fn();
const mockOffscreen = jest.fn();
const mockShot = { makeNonTextureImage: () => { mockCopyOut(); return mockShot; }, encodeToBase64: () => "abc" };
const mockSurface = { getCanvas: () => ({ drawImageRectOptions: () => {}, drawImage: () => {} }), flush: () => {}, makeImageSnapshot: () => mockShot };

jest.mock("@shopify/react-native-skia", () => ({
  FilterMode: {}, ImageFormat: {}, MipmapMode: {}, TileMode: {},
  Skia: {
    Data: { fromURI: async () => ({}) },
    Image: { MakeImageFromEncoded: () => ({ width: () => 40, height: () => 40 }) },
    ImageFilter: { MakeBlur: () => null },
    Paint: () => ({ setImageFilter: () => {} }),
    XYWHRect: () => null,
    Surface: { Make: (...a: unknown[]) => mockMake(...a), MakeOffscreen: (...a: unknown[]) => mockOffscreen(...a) },
  },
}));

import { bakeBlur } from "../../libs/skiaBlurBake";

beforeEach(() => { mockCopyOut.mockClear(); mockMake.mockReset(); mockOffscreen.mockReset(); });

it("blurs in memory without waking the graphics card", async () => {
  mockMake.mockReturnValue(mockSurface);
  await expect(bakeBlur("https://x.test/a.jpg", 100, 100, 20, "cover")).resolves.toBe("data:image/png;base64,abc");
  expect(mockOffscreen).not.toHaveBeenCalled();
  expect(mockCopyOut).not.toHaveBeenCalled();
});

it("copies the picture out when only a graphics card surface is left", async () => {
  mockMake.mockReturnValue(null);
  mockOffscreen.mockReturnValue(mockSurface);
  await expect(bakeBlur("https://x.test/b.jpg", 100, 100, 20, "cover")).resolves.toBe("data:image/png;base64,abc");
  expect(mockCopyOut).toHaveBeenCalledTimes(2);
});
