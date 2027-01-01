const mockPick = jest.fn();
const mockSheet = jest.fn();
const mockStore = jest.fn();
let mockBytes = new Uint8Array();
jest.mock("expo-document-picker", () => ({ getDocumentAsync: (o: unknown) => mockPick(o) }));
jest.mock("expo-file-system/legacy", () => ({
  EncodingType: { Base64: "base64" },
  getInfoAsync: async () => ({ exists: true, size: mockBytes.length }),
  readAsStringAsync: async () => Buffer.from(mockBytes).toString("base64"),
}));
jest.mock("expo-audio", () => ({ createAudioPlayer: jest.fn() }));
jest.mock("../../libs/editor/storage", () => ({ base64ToBytes: (s: string) => new Uint8Array(Buffer.from(s, "base64")) }));
jest.mock("../../libs/storage-upload", () => ({
  storageWalletHeaders: async () => ({ "x-wallet-address": "0xabc" }),
  uploadLocalFileToBucket: (o: { bucket: string; path: string }) => mockStore(o),
}));
jest.mock("../../services/overlay-packs.service", () => ({
  makeSheet: (f: unknown) => mockSheet(f),
  errorCode: (e: { code?: string }) => e?.code ?? "",
  isMissing: (e: { status?: number }) => e?.status === 404,
}));
jest.mock("../../libs/live-overlay/fx/config", () => ({ isCreatorMedia: () => true }));

import { pickOverlayPicture } from "../../libs/live-overlay/fx-upload";

/** The smallest thing that reads as a WebM: an EBML header that says so. */
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x87, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, ...new Array(64).fill(0)]);
/** A 1 by 1 GIF with `n` pictures in it. */
const gif = (n: number) => new Uint8Array([
  ...Buffer.from("GIF89a"), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
  ...Array.from({ length: n }, () => [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0]).flat(), 0x3b,
]);

describe("a creator's own picture, from a phone", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPick.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///a", name: "a" }] });
    mockStore.mockImplementation(async ({ bucket, path }) => `https://x/${bucket}/${path}`);
    mockSheet.mockResolvedValue("https://x/sheet.webp");
  });

  it("offers clips too", async () => {
    mockPick.mockResolvedValue({ canceled: true });
    expect(await pickOverlayPicture()).toBeNull();
    expect(mockPick.mock.calls[0][0].type).toContain("video/webm");
  });

  it("keeps a clip with the sheet phones show instead of it", async () => {
    mockBytes = WEBM;
    const got = await pickOverlayPicture();
    expect(got?.sheet).toBe("https://x/sheet.webp");
    expect(got?.url).toMatch(/feature-media\/0xabc\/overlay\/.+\.webm$/);
  });

  it.each([
    [{ code: "SHEET_LENGTH" }, "length"],
    [{ code: "SHEET_DIMENSIONS" }, "dimensions"],
    [{ status: 404 }, "type"],
    [{ status: 503 }, "failed"],
  ])("does not keep a clip no phone could show (%j)", async (err, problem) => {
    mockBytes = WEBM;
    mockSheet.mockRejectedValue(err);
    await expect(pickOverlayPicture()).rejects.toMatchObject({ problem });
    expect(mockStore).not.toHaveBeenCalled();
  });

  it("keeps a GIF with or without one, and asks for none when it does not move", async () => {
    mockBytes = gif(3);
    mockSheet.mockRejectedValue({ status: 503 });
    expect(await pickOverlayPicture()).toEqual({ url: expect.stringMatching(/community-media.+\.gif$/) });
    mockSheet.mockClear();
    mockBytes = gif(1);
    await pickOverlayPicture();
    expect(mockSheet).not.toHaveBeenCalled();
  });

  it("turns away a script with a picture's name", async () => {
    mockBytes = new Uint8Array(Buffer.from("<svg onload=alert(1)>".padEnd(80)));
    await expect(pickOverlayPicture()).rejects.toMatchObject({ problem: "type" });
  });
});
