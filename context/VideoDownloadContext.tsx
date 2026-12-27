import React, { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library";
import { useTranslation } from "react-i18next";
import type { EditorCanvasHandle } from "../components/editor/EditorCanvas";
import { downloadProject, type VideoDownloadRequest } from "../libs/editor/downloadProject";
import type { ProjectSnapshot } from "../libs/editor/types";
import { toastError } from "../libs/toast";
import { videoDownloadFailure } from "../libs/editor/videoDownloadFailure";
import { requestDownloadCopy, type DownloadCopy } from "../services/post-stats.service";

/**
 * Video saves as a queue. Up to two run at once, the rest wait their turn.
 *
 * A post with an id asks the server for its ready-made copy (the creator
 * ending already on it) and downloads that with real byte progress. Gated
 * posts, posts the server can't copy and videos with no post (an assistant
 * result) take the older path: download the source and re-encode the ending
 * in a hidden editor canvas. That canvas is one per app, so on-device renders
 * take turns even when two items run.
 *
 * Progress shows in DownloadBar, never in a blocking dialog.
 */

export type DownloadState = "waiting" | "preparing" | "saving" | "done" | "failed";

export interface DownloadItem {
  id: string;
  postId?: string;
  title: string;
  thumb?: string;
  state: DownloadState;
  /** Bytes written so far, when the size is known. */
  received: number;
  /** Bytes expected, 0 while unknown. */
  total: number;
  /** 0 to 1, across the whole save (download and any re-encode). */
  progress: number;
  error?: string;
}

export type VideoDownloadInput = VideoDownloadRequest & {
  postId?: string | number | null;
  thumbnail?: string | null;
};

export interface VideoDownloads {
  items: DownloadItem[];
  retry: (id: string) => void;
  cancel: (id: string) => void;
  dismiss: (id: string) => void;
}

/** At most this many saves at the same time. */
export const MAX_RUNNING_DOWNLOADS = 2;
/** How often to ask again while the server builds the copy. */
const POLL_MS = 1500;
/** Give the server this long to build before making the copy on the phone. */
const BUILD_TIMEOUT_MS = 4 * 60_000;
/** Network errors in a row while polling before giving up on the server copy. */
const POLL_MISSES = 3;
/** A finished batch clears itself this long after the last save. */
const DONE_LINGER_MS = 3000;
/** Share of an on-device save spent downloading the source; the rest is the re-encode. */
const SOURCE_SHARE = 0.15;

const DownloadContext = createContext<(request: VideoDownloadInput) => Promise<void>>(async () => { throw new Error("Video download renderer unavailable"); });
const DownloadsContext = createContext<VideoDownloads>({ items: [], retry: () => undefined, cancel: () => undefined, dismiss: () => undefined });
const DownloadCanvas = lazy(() => import("../components/editor/EditorCanvas"));
const noop = () => undefined;
const fontCss: string[] = [];
type SourceInfo = { duration?: number; width?: number; height?: number };
type Transfer = ReturnType<typeof FileSystem.createDownloadResumable>;
type TransferResult = Awaited<ReturnType<Transfer["downloadAsync"]>>;
type Job = {
  request: VideoDownloadInput;
  controller: AbortController | null;
  transfer: Transfer | null;
  /** False once the gallery save starts: it can't be taken back. */
  cancellable: boolean;
  waiters: Array<() => void>;
};

const abortError = () => Object.assign(new Error("Download cancelled"), { name: "AbortError" });
const isActive = (state: DownloadState) => state === "waiting" || state === "preparing" || state === "saving";
const isRunning = (state: DownloadState) => state === "preparing" || state === "saving";

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(abortError()); return; }
    const stop = () => { clearTimeout(timer); reject(abortError()); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", stop); resolve(); }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

function postIdOf(request: VideoDownloadInput): string | undefined {
  const id = request.postId;
  if (id === null || id === undefined) return undefined;
  const text = String(id).trim();
  return text ? text : undefined;
}

export function VideoDownloadProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const [items, setItems] = useState<DownloadItem[]>([]);
  const itemsRef = useRef<DownloadItem[]>([]);
  const jobs = useRef(new Map<string, Job>());
  const seq = useRef(0);
  const mounted = useRef(true);

  // The one hidden canvas that re-encodes on-device saves.
  const [project, setProject] = useState<ProjectSnapshot | null>(null);
  const renderer = useRef<EditorCanvasHandle>(null);
  const renderOwner = useRef<string | null>(null);
  const renderLock = useRef<Promise<void>>(Promise.resolve());
  const ready = useRef<{ id: string; resolve: (info: SourceInfo) => void; reject: (error: Error) => void } | null>(null);

  const commit = useCallback((next: DownloadItem[]) => {
    itemsRef.current = next;
    if (mounted.current) setItems(next);
  }, []);
  const patch = useCallback((id: string, change: Partial<DownloadItem>) => {
    if (!itemsRef.current.some((item) => item.id === id)) return;
    commit(itemsRef.current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }, [commit]);
  const settle = useCallback((job: Job | undefined) => {
    if (!job) return;
    const waiters = job.waiters.splice(0);
    for (const resolve of waiters) resolve();
  }, []);
  const drop = useCallback((id: string) => {
    const job = jobs.current.get(id);
    jobs.current.delete(id);
    commit(itemsRef.current.filter((item) => item.id !== id));
    settle(job);
  }, [commit, settle]);

  /** Waits for the hidden canvas; resolves with the function that frees it. */
  const takeRenderer = useCallback((signal: AbortSignal) => new Promise<() => void>((resolve, reject) => {
    const previous = renderLock.current;
    let release: () => void = noop;
    const mine = new Promise<void>((done) => { release = done; });
    renderLock.current = previous.then(() => mine);
    void previous.then(() => {
      if (signal.aborted) { release(); reject(abortError()); } else resolve(release);
    });
  }), []);

  /** Downloads the server's branded copy. Null means: make it on the phone. */
  const serverCopy = useCallback(async (id: string, job: Job, postId: string, target: string, signal: AbortSignal): Promise<string | null> => {
    const check = () => { if (signal.aborted) throw abortError(); };
    const deadline = Date.now() + BUILD_TIMEOUT_MS;
    let misses = 0;
    let found: { url: string; bytes: number } | null = null;
    while (!found) {
      check();
      let copy: DownloadCopy;
      try {
        copy = await requestDownloadCopy(postId);
        misses = 0;
      } catch {
        check();
        misses += 1;
        if (misses >= POLL_MISSES) return null;
        copy = { state: "building" };
      }
      check();
      if (copy.state === "ready") { found = { url: copy.url, bytes: copy.bytes }; break; }
      if (copy.state !== "building" || Date.now() >= deadline) return null;
      await sleep(POLL_MS, signal);
    }
    if (!found) return null;
    const { url, bytes } = found;
    patch(id, { state: "saving", received: 0, total: bytes, progress: 0 });
    let shown = 0;
    const transfer = FileSystem.createDownloadResumable(url, target, {}, (p) => {
      if (signal.aborted || !mounted.current) return;
      const total = p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : bytes;
      const progress = total > 0 ? Math.min(1, p.totalBytesWritten / total) : 0;
      // A repaint per percent is plenty.
      if (progress - shown < 0.01 && progress < 1) return;
      shown = progress;
      patch(id, { received: p.totalBytesWritten, total, progress });
    });
    job.transfer = transfer;
    let result: TransferResult;
    try {
      result = await transfer.downloadAsync();
    } catch {
      check();
      return null;
    } finally {
      job.transfer = null;
    }
    check();
    if (!result || result.status < 200 || result.status >= 300) return null;
    return result.uri;
  }, [patch]);

  /** The older path: download the source, re-encode the ending, save. */
  const renderOnDevice = useCallback(async (id: string, job: Job, target: string, signal: AbortSignal) => {
    const check = () => { if (signal.aborted) throw abortError(); };
    const { request } = job;
    let mediaId: string | null = null;
    let releaseMedia: ((media: string) => void) | null = null;
    let output: string | null = null;
    let stage = "queue", lastProgress = 0;
    let exportInfo: SourceInfo = {};
    patch(id, { state: "preparing", received: 0, total: 0, progress: 0 });
    const release = await takeRenderer(signal);
    renderOwner.current = id;
    const report = (progress: number, extra?: Partial<DownloadItem>) => {
      lastProgress = progress;
      if (!signal.aborted && mounted.current) patch(id, { state: "saving", progress, ...extra });
    };
    try {
      check();
      let source = request.url;
      let mime = "video/mp4";
      stage = "download";
      report(0);
      if (!source.startsWith("file://")) {
        let shown = 0;
        const transfer = FileSystem.createDownloadResumable(source, target, {}, (p) => {
          const total = p.totalBytesExpectedToWrite;
          const share = total > 0 ? p.totalBytesWritten / total : 0;
          if (share - shown < 0.02 && share < 1) return;
          shown = share;
          report(SOURCE_SHARE * share, { received: p.totalBytesWritten, total: Math.max(0, total) });
        });
        job.transfer = transfer;
        let result: TransferResult;
        try { result = await transfer.downloadAsync(); } finally { job.transfer = null; }
        check();
        if (!result || result.status < 200 || result.status >= 300) throw new Error("Video download failed");
        source = result.uri;
        mime = result.headers?.["Content-Type"] || result.headers?.["content-type"] || mime;
      }
      const { registerDownloadMedia, releaseDownloadMedia } = await import("../libs/editor/storage");
      releaseMedia = releaseDownloadMedia;
      check();
      const meta = registerDownloadMedia(source, request.title || "video", mime);
      mediaId = meta.id;
      stage = "metadata";
      const info = await new Promise<SourceInfo>((resolve, reject) => {
        const timer = setTimeout(() => finish(new Error("Video metadata did not load")), 300000);
        const abort = () => finish(abortError());
        const finish = (error?: Error, value?: SourceInfo) => {
          clearTimeout(timer); signal.removeEventListener("abort", abort);
          ready.current = null;
          if (error) reject(error); else resolve(value || {});
        };
        ready.current = { id: meta.id, resolve: (value) => finish(undefined, value), reject: (error) => finish(error) };
        signal.addEventListener("abort", abort, { once: true });
        if (mounted.current) setProject(downloadProject(meta.id, { duration: 1, width: 2, height: 2 }, request.title));
        if (signal.aborted) abort();
      });
      check();
      exportInfo = info; stage = "export";
      const snapshot = downloadProject(meta.id, info, request.title);
      if (!renderer.current) throw new Error("Video renderer unavailable");
      const out = await renderer.current.exportVideo({
        width: snapshot.settings.width, height: snapshot.settings.height, bitrate: 8_000_000,
        title: snapshot.title, username: request.username || "", avatarUrl: request.avatarUrl, snapshot, replaceEnding: true,
      }, (p) => report(SOURCE_SHARE + p * (1 - SOURCE_SHARE)));
      output = out.uri;
      check();
      stage = "save";
      job.cancellable = false;
      await MediaLibrary.saveToLibraryAsync(out.uri);
    } catch (error) {
      if (!signal.aborted && (error as Error)?.name !== "AbortError") {
        console.warn("[Video download] Failed", videoDownloadFailure(error, { stage, progress: lastProgress, width: exportInfo.width, height: exportInfo.height }));
      }
      throw error;
    } finally {
      ready.current = null;
      renderOwner.current = null;
      if (mounted.current) setProject(null);
      release();
      if (mediaId) releaseMedia?.(mediaId);
      if (output) await FileSystem.deleteAsync(output, { idempotent: true }).catch(() => undefined);
    }
  }, [patch, takeRenderer]);

  const pumpRef = useRef<() => void>(noop);

  const run = useCallback(async (id: string) => {
    const job = jobs.current.get(id);
    if (!job) return;
    const controller = new AbortController();
    const { signal } = controller;
    job.controller = controller;
    job.cancellable = true;
    const stamp = id + "-" + Date.now();
    const copyFile = (FileSystem.cacheDirectory || "") + "video-download-" + stamp + ".mp4";
    const sourceFile = (FileSystem.cacheDirectory || "") + "video-source-" + stamp + ".mp4";
    let stage = "permission";
    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (signal.aborted) return;
      if (permission.status !== "granted") {
        if (mounted.current) toastError(tRef.current("editor.app.photosPermission"));
        drop(id);
        return;
      }
      const postId = postIdOf(job.request);
      let saved = false;
      if (postId) {
        stage = "copy";
        const file = await serverCopy(id, job, postId, copyFile, signal);
        if (signal.aborted) return;
        if (file) {
          stage = "save";
          job.cancellable = false;
          patch(id, { progress: 1 });
          await MediaLibrary.saveToLibraryAsync(file);
          saved = true;
        }
      }
      if (!saved) {
        stage = "render";
        await renderOnDevice(id, job, sourceFile, signal);
      }
      patch(id, { state: "done", progress: 1, error: undefined });
      settle(job);
    } catch (error) {
      if (signal.aborted || (error as Error)?.name === "AbortError") return;
      // renderOnDevice logs its own failures with the stage it reached.
      if (stage !== "render") console.warn("[Video download] Failed", videoDownloadFailure(error, { stage }));
      patch(id, { state: "failed", error: (error as Error)?.message || "failed" });
      settle(job);
    } finally {
      job.controller = null;
      job.transfer = null;
      job.cancellable = false;
      await FileSystem.deleteAsync(copyFile, { idempotent: true }).catch(() => undefined);
      await FileSystem.deleteAsync(sourceFile, { idempotent: true }).catch(() => undefined);
      if (mounted.current) pumpRef.current();
    }
  }, [drop, patch, renderOnDevice, serverCopy, settle]);

  const pump = useCallback(() => {
    let free = MAX_RUNNING_DOWNLOADS - itemsRef.current.filter((item) => isRunning(item.state)).length;
    for (const item of itemsRef.current) {
      if (free <= 0) break;
      if (item.state !== "waiting") continue;
      free -= 1;
      patch(item.id, { state: "preparing", received: 0, total: 0, progress: 0, error: undefined });
      void run(item.id);
    }
  }, [patch, run]);
  pumpRef.current = pump;

  const cancel = useCallback((id: string) => {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item) return;
    if (!isRunning(item.state)) { drop(id); return; }
    const job = jobs.current.get(id);
    if (!job || !job.cancellable || !job.controller || job.controller.signal.aborted) return;
    job.controller.abort();
    void job.transfer?.cancelAsync().catch(() => undefined);
    if (renderOwner.current === id) {
      renderer.current?.cancelExport();
      ready.current?.reject(abortError());
    }
    drop(id);
    pump();
  }, [drop, pump]);

  const retry = useCallback((id: string) => {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item || item.state !== "failed" || !jobs.current.has(id)) return;
    patch(id, { state: "waiting", received: 0, total: 0, progress: 0, error: undefined });
    pump();
  }, [patch, pump]);

  const dismiss = useCallback((id: string) => {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item) return;
    if (isRunning(item.state)) { cancel(id); return; }
    drop(id);
  }, [cancel, drop]);

  const download = useCallback((request: VideoDownloadInput): Promise<void> => {
    if (!request?.url) return Promise.resolve();
    const postId = postIdOf(request);
    const same = itemsRef.current.find((item) => (
      postId ? item.postId === postId : !item.postId && jobs.current.get(item.id)?.request.url === request.url
    ));
    if (same && isActive(same.state)) return Promise.resolve();
    if (same && same.state === "failed") { retry(same.id); return Promise.resolve(); }
    if (same) drop(same.id);
    seq.current += 1;
    const id = "download-" + seq.current;
    return new Promise<void>((resolve) => {
      jobs.current.set(id, { request, controller: null, transfer: null, cancellable: false, waiters: [resolve] });
      commit([...itemsRef.current, {
        id, postId, title: request.title || "video", thumb: request.thumbnail || undefined,
        state: "waiting", received: 0, total: 0, progress: 0,
      }]);
      pump();
    });
  }, [commit, drop, pump, retry]);

  // Once nothing is left to save, finished saves clear themselves. Failed
  // ones stay until retried or closed.
  const settled = items.length > 0 && !items.some((item) => isActive(item.state)) && items.some((item) => item.state === "done");
  useEffect(() => {
    if (!settled) return;
    const timer = setTimeout(() => {
      for (const item of itemsRef.current) if (item.state === "done") drop(item.id);
    }, DONE_LINGER_MS);
    return () => clearTimeout(timer);
  }, [settled, drop]);

  useEffect(() => {
    mounted.current = true;
    const running = jobs.current;
    return () => {
      mounted.current = false;
      for (const job of running.values()) {
        if (!job.cancellable || !job.controller) continue;
        job.controller.abort();
        void job.transfer?.cancelAsync().catch(() => undefined);
      }
      if (renderOwner.current) renderer.current?.cancelExport();
      ready.current?.reject(abortError());
    };
  }, []);

  const downloads = useMemo<VideoDownloads>(() => ({ items, retry, cancel, dismiss }), [items, retry, cancel, dismiss]);

  return <DownloadContext.Provider value={download}>
    <DownloadsContext.Provider value={downloads}>
      {children}
      {project && <View pointerEvents="none" style={styles.renderer}>
        <Suspense fallback={null}>
          <DownloadCanvas ref={renderer} project={project} time={0} fontCss={fontCss} selectedId={null}
            onSelect={noop} onLiveChange={noop} onGestureEnd={noop} onEditText={noop}
            onMediaReady={(mediaId, info) => { if (ready.current?.id === mediaId) ready.current.resolve(info); }}
            onMissingMedia={(ids) => { if (ready.current && ids.includes(ready.current.id)) ready.current.reject(new Error("Video source missing")); }} />
        </Suspense>
      </View>}
    </DownloadsContext.Provider>
  </DownloadContext.Provider>;
}

/** Starts a video save. Resolves when it is saved, fails, or is cancelled. */
export const useVideoDownload = () => useContext(DownloadContext);
/** The save queue, for the download strip and its list. */
export const useVideoDownloads = () => useContext(DownloadsContext);

const styles = StyleSheet.create({
  renderer: { position: "absolute", left: -100, top: 0, width: 2, height: 2, opacity: 0 },
});
