const mockStore = new Map<string, string>();
jest.mock("../../libs/storage", () => ({
  storage: {
    getString: (key: string) => mockStore.get(key),
    set: (key: string, value: string) => { mockStore.set(key, value); },
    delete: (key: string) => { mockStore.delete(key); },
  },
}));
const mockSave = jest.fn((_wallet: string, _patch: Record<string, unknown>) => Promise.resolve());
jest.mock("../../libs/feed-interests", () => ({ saveAccountPrefs: (wallet: string, patch: Record<string, unknown>) => mockSave(wallet, patch) }));
const mockDownload = jest.fn(async (_from: string, to: string) => ({ status: 200, uri: to }));
jest.mock("expo-file-system/legacy", () => ({ cacheDirectory: "file:///cache/", downloadAsync: (from: string, to: string) => mockDownload(from, to) }));

import { SAVED_GIFS_MAX, getSavedGifs, sanitiseSavedGifs, saveSavedGifs } from "../../libs/savedGifs";
import { gifAttachment, isGiphyGif } from "../../libs/gif-attachment";

const cat = "https://media1.giphy.com/media/cat/200w.gif";

test("keeps only https addresses, once each, up to the limit", () => {
  expect(sanitiseSavedGifs([cat, cat, "http://a.b/c.gif", 4, "file:///x.gif"])).toEqual([cat]);
  expect(sanitiseSavedGifs(Array.from({ length: 300 }, (_, i) => `https://a.b/${i}.gif`))).toHaveLength(SAVED_GIFS_MAX);
});

test("a saved GIF goes to its own account and is not seen by another", () => {
  saveSavedGifs([cat], "0xAA");
  expect(mockSave).toHaveBeenCalledWith("0xaa", { savedGifs: [cat] });
  expect(getSavedGifs("0xaa")).toEqual([cat]);
  expect(getSavedGifs("0xbb")).toEqual([]);
  expect(getSavedGifs(null)).toEqual([]);
});

test("a comment links a Giphy GIF and attaches any other as a file", async () => {
  expect(await gifAttachment(cat)).toEqual({ type: "gif", url: cat });
  expect(await gifAttachment("https://example.com/dog.gif")).toMatchObject({ type: "image", mimeType: "image/gif" });
  expect(await gifAttachment("https://media.tenor.com/dog.gif", isGiphyGif)).toMatchObject({ type: "image" });
  mockDownload.mockResolvedValueOnce({ status: 404, uri: "" });
  await expect(gifAttachment("https://example.com/gone.gif")).rejects.toThrow();
});
