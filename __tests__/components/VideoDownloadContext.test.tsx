import React from "react";
import { act, render, waitFor } from "@testing-library/react-native";
import * as MediaLibrary from "expo-media-library";
import * as FileSystem from "expo-file-system/legacy";
import { VideoDownloadProvider, useVideoDownload, useVideoDownloads, type VideoDownloadInput, type VideoDownloads } from "../../context/VideoDownloadContext";
import { toastError } from "../../libs/toast";
import { releaseDownloadMedia } from "../../libs/editor/storage";
import { requestDownloadCopy } from "../../services/post-stats.service";

jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", Modal: "Modal", Pressable: "Pressable", ActivityIndicator: "ActivityIndicator",
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("expo-file-system/legacy", () => ({ cacheDirectory: "file://cache/", deleteAsync: jest.fn(), createDownloadResumable: jest.fn() }));
jest.mock("expo-media-library", () => ({ requestPermissionsAsync: jest.fn(), saveToLibraryAsync: jest.fn() }));
jest.mock("../../libs/toast", () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock("../../libs/editor/storage", () => ({ registerDownloadMedia: jest.fn(() => ({ id: "source-media" })), releaseDownloadMedia: jest.fn() }));
jest.mock("../../services/post-stats.service", () => ({ requestDownloadCopy: jest.fn() }));
jest.mock("../../libs", () => ({ apiClient: { post: jest.fn() } }));
jest.mock("../../services/anonView.service", () => ({ getAnonViewerId: jest.fn() }));
const mockExport = jest.fn(), mockCancel = jest.fn();
jest.mock("../../components/editor/EditorCanvas", () => {
  const R = require("react");
  return { __esModule: true, default: R.forwardRef((props: any, ref: any) => {
    R.useImperativeHandle(ref, () => ({ exportVideo: mockExport, cancelExport: mockCancel }));
    R.useEffect(() => { props.onMediaReady("source-media", { duration: 2, width: 3840, height: 2160 }); }, [props.project.id]);
    return R.createElement("Canvas");
  }) };
});

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((finish, fail) => { resolve = finish; reject = fail; });
  return { promise, resolve, reject };
}
type Progress = { totalBytesWritten: number; totalBytesExpectedToWrite: number };
type Transfer = { url: string; target: string; progress: (p: Progress) => void; result: ReturnType<typeof deferred<any>>; cancelAsync: jest.Mock };

let start!: (request: VideoDownloadInput) => Promise<void>;
let queue!: VideoDownloads;
function Handle() { start = useVideoDownload(); queue = useVideoDownloads(); return null; }
let encoded: ReturnType<typeof deferred<{ uri: string }>>, saved: ReturnType<typeof deferred<void>>;
let transfers: Transfer[];
const copyMock = requestDownloadCopy as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  encoded = deferred<{ uri: string }>(); saved = deferred<void>(); transfers = [];
  mockExport.mockReturnValue(encoded.promise);
  mockCancel.mockImplementation(() => encoded.reject(Object.assign(new Error("Cancelled"), { name: "AbortError" })));
  (FileSystem.deleteAsync as jest.Mock).mockResolvedValue(undefined);
  (FileSystem.createDownloadResumable as jest.Mock).mockImplementation((url: string, target: string, _options: unknown, progress: (p: Progress) => void) => {
    const entry: Transfer = { url, target, progress, result: deferred<any>(), cancelAsync: jest.fn().mockResolvedValue(undefined) };
    transfers.push(entry);
    return { downloadAsync: () => entry.result.promise, cancelAsync: entry.cancelAsync };
  });
  (MediaLibrary.requestPermissionsAsync as jest.Mock).mockResolvedValue({ status: "granted" });
  (MediaLibrary.saveToLibraryAsync as jest.Mock).mockReturnValue(saved.promise);
  copyMock.mockResolvedValue({ state: "unavailable" });
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => { jest.restoreAllMocks(); });

function mount() {
  return render(<VideoDownloadProvider><Handle /></VideoDownloadProvider>);
}
function begin(request: VideoDownloadInput): Promise<void> {
  let pending!: Promise<void>;
  act(() => { pending = start(request); });
  return pending;
}

it("saves the server's ready copy with byte progress and never shows a blocking dialog", async () => {
  copyMock.mockResolvedValue({ state: "ready", url: "https://cdn.test/42-dl.mp4", bytes: 1000 });
  const screen = mount();
  const pending = begin({ url: "https://cdn.test/42.mp4", title: "Clip", postId: 42, thumbnail: "https://cdn.test/42.jpg" });
  await waitFor(() => expect(transfers).toHaveLength(1));
  expect(copyMock).toHaveBeenCalledWith("42");
  expect(transfers[0].url).toBe("https://cdn.test/42-dl.mp4");
  await waitFor(() => expect(queue.items).toMatchObject([{ postId: "42", title: "Clip", thumb: "https://cdn.test/42.jpg", state: "saving", total: 1000 }]));
  await act(async () => { transfers[0].progress({ totalBytesWritten: 500, totalBytesExpectedToWrite: 1000 }); });
  expect(queue.items[0]).toMatchObject({ received: 500, total: 1000, progress: 0.5 });
  await act(async () => { transfers[0].result.resolve({ status: 200, uri: "file://cache/copy.mp4", headers: {} }); });
  await waitFor(() => expect(MediaLibrary.saveToLibraryAsync).toHaveBeenCalledWith("file://cache/copy.mp4"));
  await act(async () => { saved.resolve(undefined); await pending; });
  expect(queue.items[0].state).toBe("done");
  expect(mockExport).not.toHaveBeenCalled();
  await waitFor(() => expect(FileSystem.deleteAsync).toHaveBeenCalledWith(transfers[0].target, { idempotent: true }));
  expect(screen.UNSAFE_queryAllByType("Modal" as any)).toHaveLength(0);
});

it("falls back to the on-device render when the server refuses a gated post", async () => {
  copyMock.mockResolvedValue({ state: "unavailable", status: 403 });
  mount();
  const pending = begin({ url: "file://source.mp4", postId: 7, username: "creator", avatarUrl: "https://cdn/creator.png" });
  await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1));
  expect(copyMock).toHaveBeenCalledWith("7");
  expect(transfers).toHaveLength(0);
  expect(mockExport.mock.calls[0][0]).toMatchObject({ width: 3840, height: 2160, bitrate: 8_000_000, username: "creator", avatarUrl: "https://cdn/creator.png", replaceEnding: true });
  await act(async () => { mockExport.mock.calls[0][1](0.5); });
  expect(queue.items[0].state).toBe("saving");
  expect(queue.items[0].progress).toBeCloseTo(0.575);
  await act(async () => { encoded.resolve({ uri: "file://output.mp4" }); });
  await waitFor(() => expect(MediaLibrary.saveToLibraryAsync).toHaveBeenCalledWith("file://output.mp4"));
  await act(async () => { saved.resolve(undefined); await pending; });
  expect(queue.items[0].state).toBe("done");
  expect(releaseDownloadMedia).toHaveBeenCalledWith("source-media");
  expect(FileSystem.deleteAsync).toHaveBeenCalledWith("file://output.mp4", { idempotent: true });
  expect(jest.mocked(console.warn)).not.toHaveBeenCalled();
});

it("runs at most two saves at once and starts the next when one finishes", async () => {
  copyMock.mockImplementation(async (id: string) => ({ state: "ready", url: `https://cdn.test/${id}-dl.mp4`, bytes: 10 }));
  (MediaLibrary.saveToLibraryAsync as jest.Mock).mockResolvedValue(undefined);
  mount();
  void begin({ url: "https://cdn.test/1.mp4", postId: 1 });
  void begin({ url: "https://cdn.test/2.mp4", postId: 2 });
  void begin({ url: "https://cdn.test/3.mp4", postId: 3 });
  await waitFor(() => expect(transfers).toHaveLength(2));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  expect(transfers).toHaveLength(2);
  expect(queue.items.map((item) => item.state)).toEqual(["saving", "saving", "waiting"]);
  await act(async () => { transfers[0].result.resolve({ status: 200, uri: "file://cache/1.mp4", headers: {} }); });
  await waitFor(() => expect(transfers).toHaveLength(3));
  expect(transfers[2].url).toBe("https://cdn.test/3-dl.mp4");
  await waitFor(() => expect(queue.items.map((item) => item.state)).toEqual(["done", "saving", "saving"]));
});

it("keeps one entry when the same post is saved again while it runs", async () => {
  mount();
  void begin({ url: "file://source.mp4", postId: 9 });
  void begin({ url: "file://source.mp4", postId: 9 });
  expect(queue.items).toHaveLength(1);
});

it("cancels a running render once and takes it off the list", async () => {
  mount();
  const pending = begin({ url: "file://source.mp4", username: "creator" });
  await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1));
  expect(copyMock).not.toHaveBeenCalled();
  const id = queue.items[0].id;
  await act(async () => { queue.cancel(id); await pending; });
  await act(async () => { queue.cancel(id); });
  expect(mockCancel).toHaveBeenCalledTimes(1);
  expect(queue.items).toHaveLength(0);
  expect(MediaLibrary.saveToLibraryAsync).not.toHaveBeenCalled();
  expect(toastError).not.toHaveBeenCalled();
});

it("marks a failed save and runs it again on retry", async () => {
  mount();
  const pending = begin({ url: "file://source.mp4" });
  await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(1));
  await act(async () => { encoded.reject(new Error("Encoder failed")); await pending; });
  expect(queue.items[0].state).toBe("failed");
  expect(releaseDownloadMedia).toHaveBeenCalledWith("source-media");
  encoded = deferred<{ uri: string }>(); mockExport.mockReturnValue(encoded.promise);
  await act(async () => { queue.retry(queue.items[0].id); });
  await waitFor(() => expect(mockExport).toHaveBeenCalledTimes(2));
  await act(async () => { encoded.resolve({ uri: "file://output.mp4" }); saved.resolve(undefined); });
  await waitFor(() => expect(queue.items[0].state).toBe("done"));
});

it("drops the save and says why when photo access is refused", async () => {
  (MediaLibrary.requestPermissionsAsync as jest.Mock).mockResolvedValue({ status: "denied" });
  mount();
  const pending = begin({ url: "file://source.mp4", postId: 3 });
  await act(async () => { await pending; });
  expect(toastError).toHaveBeenCalledWith("editor.app.photosPermission");
  expect(queue.items).toHaveLength(0);
  expect(copyMock).not.toHaveBeenCalled();
});

describe("requestDownloadCopy", () => {
  it("asks with the viewer id and reads ready, building and gated answers", async () => {
    const { requestDownloadCopy: real } = jest.requireActual("../../services/post-stats.service") as typeof import("../../services/post-stats.service");
    const { apiClient } = jest.requireMock("../../libs") as { apiClient: { post: jest.Mock } };
    const { getAnonViewerId } = jest.requireMock("../../services/anonView.service") as { getAnonViewerId: jest.Mock };
    getAnonViewerId.mockResolvedValue("anon-1");
    apiClient.post.mockResolvedValueOnce({ status: true, state: "ready", url: "https://cdn.test/5-dl.mp4", bytes: 12 });
    await expect(real("5")).resolves.toEqual({ state: "ready", url: "https://cdn.test/5-dl.mp4", bytes: 12 });
    expect(apiClient.post).toHaveBeenLastCalledWith("/post-stats/download-copy", { tokenId: 5 }, expect.objectContaining({ headers: { "x-viewer-id": "anon-1" } }));
    apiClient.post.mockResolvedValueOnce({ status: true, state: "building" });
    await expect(real(5)).resolves.toEqual({ state: "building" });
    apiClient.post.mockRejectedValueOnce(Object.assign(new Error("gated"), { status: 403 }));
    await expect(real(5)).resolves.toEqual({ state: "unavailable", status: 403 });
    apiClient.post.mockRejectedValueOnce(new Error("Network request failed"));
    await expect(real(5)).rejects.toThrow("Network request failed");
  });
});
