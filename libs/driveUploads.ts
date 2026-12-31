/**
 * My Files uploader, the app side of the website's uploader in
 * src/lib/api/dehub/drive.ts.
 *
 * Files go straight to the bucket in signed pieces (16 MB, three at a time,
 * two files at once), so a 2 GB file never passes through the API. A stopped
 * upload carries on from the pieces the bucket already has
 * (GET drive/uploads/:id). The list lives in this module, not in a screen, so
 * leaving My Files does not stop anything while the app stays open.
 *
 * Reading a piece: expo-file-system's legacy reader takes a byte range
 * (position + length) as base64. That text is written straight back out as a
 * small file in the cache and sent with uploadAsync, which streams the file
 * natively. Bytes are never decoded in JS, and the progress callback reports
 * what has gone out. A file that is a single piece is sent from the picked
 * file itself.
 */
import * as FileSystem from 'expo-file-system/legacy';
import NetInfo from '@react-native-community/netinfo';
import { driveCall, driveErrorCode, type DriveFile } from '../services/drive.service';

export type UploadState = 'waiting' | 'uploading' | 'saved' | 'failed' | 'full' | 'offline' | 'too_big';

export interface UploadJob {
  key: string;
  name: string;
  size: number;
  folderId: string | null;
  state: UploadState;
  /** 0..1 */
  progress: number;
  startedAt: number;
  uploadId?: string;
  file?: DriveFile;
  error?: string;
}

/** A file picked on the device (expo-document-picker asset). */
export interface UploadSource {
  uri: string;
  name: string;
  size: number;
  mimeType?: string | null;
}

const MAX_PARALLEL_PIECES = 3;
const MAX_FILES_AT_ONCE = 2;
const MAX_ATTEMPTS = 5;

type Listener = (jobs: UploadJob[]) => void;
const listeners = new Set<Listener>();
const sources = new Map<string, UploadSource>();
const cancelled = new Set<string>();
const tasks = new Map<string, Set<FileSystem.UploadTask>>();
/** Jobs with a run in progress (sending, or waiting for the network). */
const active = new Set<string>();
let jobs: UploadJob[] = [];
const savedListeners = new Set<(job: UploadJob) => void>();

function emit() {
  const snapshot = jobs.map((j) => ({ ...j }));
  listeners.forEach((l) => l(snapshot));
}

function patch(key: string, changes: Partial<UploadJob>) {
  if (!jobs.some((j) => j.key === key)) return;
  jobs = jobs.map((j) => (j.key === key ? { ...j, ...changes } : j));
  emit();
}

export function subscribeUploads(listener: Listener): () => void {
  listeners.add(listener);
  listener(jobs.map((j) => ({ ...j })));
  return () => { listeners.delete(listener); };
}

/** Called once per saved file, so a screen can refresh its list. */
export function onUploadSaved(cb: (job: UploadJob) => void): () => void {
  savedListeners.add(cb);
  return () => { savedListeners.delete(cb); };
}

export function clearFinishedUploads() {
  jobs = jobs.filter((j) => j.state !== 'saved');
  emit();
}

export function dismissUpload(key: string) {
  const job = jobs.find((j) => j.key === key);
  if (active.has(key)) cancelled.add(key);
  tasks.get(key)?.forEach((t) => { void t.cancelAsync().catch(() => undefined); });
  tasks.delete(key);
  if (job?.uploadId && job.state !== 'saved') {
    void driveCall(`/uploads/${job.uploadId}`, { method: 'DELETE' }).catch(() => undefined);
  }
  sources.delete(key);
  jobs = jobs.filter((j) => j.key !== key);
  emit();
  pump();
}

/** Hands back each file's key, so a caller can follow just its own. */
export function queueUploads(files: UploadSource[], folderId: string | null, maxBytes = 2 * 1024 ** 3): string[] {
  const keys: string[] = [];
  for (const file of files) {
    const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    keys.push(key);
    sources.set(key, file);
    jobs = [...jobs, {
      key,
      name: file.name,
      size: file.size,
      folderId,
      state: file.size > maxBytes ? 'too_big' : 'waiting',
      progress: 0,
      startedAt: Date.now(),
    }];
  }
  emit();
  pump();
  return keys;
}

export function retryUpload(key: string) {
  const job = jobs.find((j) => j.key === key);
  if (!job || !sources.has(key) || active.has(key)) return;
  patch(key, { state: 'waiting', error: undefined });
  pump();
}

function pump() {
  watchNetwork();
  const next = jobs.filter((j) => j.state === 'waiting' && !active.has(j.key)).slice(0, Math.max(0, MAX_FILES_AT_ONCE - active.size));
  for (const job of next) void run(job.key);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function isOffline(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return state.isConnected === false;
  } catch {
    return false;
  }
}

class Cancelled extends Error {
  constructor() { super('cancelled'); }
}

function headerValue(headers: Record<string, string> | undefined, name: string): string | null {
  if (!headers) return null;
  const wanted = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) if (k.toLowerCase() === wanted) return v;
  return null;
}

/** Sends one piece and returns the bucket's ETag for it. */
async function putPiece(
  key: string,
  url: string,
  source: UploadSource,
  start: number,
  length: number,
  whole: boolean,
  onProgress: (sent: number) => void,
): Promise<string | null> {
  let fileUri = source.uri;
  let temp: string | null = null;
  try {
    if (!whole) {
      const base64 = await FileSystem.readAsStringAsync(source.uri, { encoding: FileSystem.EncodingType.Base64, position: start, length });
      temp = `${FileSystem.cacheDirectory ?? ''}drive-piece-${key}-${start}.bin`;
      await FileSystem.writeAsStringAsync(temp, base64, { encoding: FileSystem.EncodingType.Base64 });
      fileUri = temp;
    }
    const task = FileSystem.createUploadTask(
      url,
      fileUri,
      { httpMethod: 'PUT', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT },
      (p) => onProgress(p.totalBytesSent),
    );
    const set = tasks.get(key) ?? new Set<FileSystem.UploadTask>();
    set.add(task);
    tasks.set(key, set);
    try {
      if (cancelled.has(key)) throw new Cancelled();
      const res = await task.uploadAsync();
      if (cancelled.has(key)) throw new Cancelled();
      if (!res) throw new Error('network');
      if (res.status < 200 || res.status >= 300) throw new Error(`piece_${res.status}`);
      return headerValue(res.headers, 'ETag');
    } finally {
      set.delete(task);
    }
  } finally {
    if (temp) await FileSystem.deleteAsync(temp, { idempotent: true }).catch(() => undefined);
  }
}

async function run(key: string) {
  const source = sources.get(key);
  const job = jobs.find((j) => j.key === key);
  if (!source || !job || active.has(key)) return;
  active.add(key);
  cancelled.delete(key);
  patch(key, { state: 'uploading', progress: Math.max(job.progress, 0.001) });
  try {
    let uploadId = job.uploadId;
    let partSize = 16 * 1024 * 1024;
    let partCount = Math.max(1, Math.ceil(source.size / partSize));
    const done = new Map<number, string | null>();

    if (uploadId) {
      const state = await driveCall<{ partSize: number; partCount: number; parts: { partNumber: number; etag: string }[] }>(`/uploads/${uploadId}`);
      partSize = state.partSize;
      partCount = state.partCount;
      for (const p of state.parts) done.set(p.partNumber, p.etag);
    } else {
      const started = await driveCall<{ deduped: boolean; uploadId?: string; partSize?: number; partCount?: number; file: DriveFile }>('/uploads', {
        method: 'POST',
        body: { name: source.name, size: source.size, mime: source.mimeType || 'application/octet-stream', folderId: job.folderId || undefined },
      });
      if (cancelled.has(key)) {
        if (started.uploadId && !started.deduped) {
          void driveCall(`/uploads/${started.uploadId}`, { method: 'DELETE' }).catch(() => undefined);
        }
        return;
      }
      if (started.deduped) {
        patch(key, { state: 'saved', progress: 1, file: started.file });
        sources.delete(key);
        const saved = jobs.find((j) => j.key === key);
        if (saved) savedListeners.forEach((cb) => cb(saved));
        return;
      }
      uploadId = started.uploadId!;
      partSize = started.partSize!;
      partCount = started.partCount!;
      patch(key, { uploadId });
    }

    const loaded = new Map<number, number>();
    const pieceLength = (n: number) => Math.max(0, Math.min(partSize, source.size - (n - 1) * partSize));
    for (const n of done.keys()) loaded.set(n, pieceLength(n));
    const report = () => {
      let sum = 0;
      loaded.forEach((v) => (sum += v));
      patch(key, { progress: Math.max(0.001, Math.min(0.99, source.size ? sum / source.size : 0.99)) });
    };
    report();

    const queue = Array.from({ length: partCount }, (_, i) => i + 1).filter((n) => !done.has(n));
    let urls: Record<number, string> = {};
    const urlFor = async (n: number) => {
      if (!urls[n]) {
        const wanted = [n, ...queue.filter((p) => p !== n && !urls[p])].slice(0, 32);
        const res = await driveCall<{ urls: Record<number, string> }>(`/uploads/${uploadId}/parts`, { method: 'POST', body: { parts: wanted } });
        urls = { ...urls, ...res.urls };
      }
      return urls[n];
    };

    const worker = async () => {
      while (queue.length) {
        if (cancelled.has(key)) throw new Cancelled();
        const n = queue.shift()!;
        const start = (n - 1) * partSize;
        const length = pieceLength(n);
        for (let attempt = 0; ; attempt++) {
          if (cancelled.has(key)) return;
          // Release the slot while offline. Resume from confirmed parts on reconnect.
          if (await isOffline()) throw new Error('offline');
          if (cancelled.has(key)) return;
          try {
            const url = await urlFor(n);
            if (cancelled.has(key)) return;
            const etag = await putPiece(key, url, source, start, length, partCount === 1 && start === 0 && length === source.size, (sent) => {
              loaded.set(n, Math.min(sent, length));
              report();
            });
            done.set(n, etag);
            loaded.set(n, length);
            report();
            break;
          } catch (err) {
            if (cancelled.has(key) || err instanceof Cancelled || attempt >= MAX_ATTEMPTS - 1) throw err;
            loaded.set(n, 0);
            // An expired signature: ask for a fresh one.
            delete urls[n];
            await sleep(1000 * 2 ** attempt);
          }
        }
      }
    };
    const results = await Promise.allSettled(Array.from({ length: Math.min(MAX_PARALLEL_PIECES, Math.max(1, queue.length)) }, worker));

    if (cancelled.has(key)) return;
    const failure = results.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    const parts = [...done.entries()].filter(([, etag]) => !!etag).map(([partNumber, etag]) => ({ partNumber, etag }));
    const completed = await driveCall<{ file: DriveFile }>(`/uploads/${uploadId}/complete`, { method: 'POST', body: { parts } });
    patch(key, { state: 'saved', progress: 1, file: completed.file });
    sources.delete(key);
    const saved = jobs.find((j) => j.key === key);
    if (saved) savedListeners.forEach((cb) => cb(saved));
  } catch (err) {
    if (err instanceof Cancelled || cancelled.has(key)) return;
    const code = driveErrorCode(err);
    const offline = await isOffline();
    patch(key, {
      state: code === 'storage_full' ? 'full' : code === 'file_too_big' ? 'too_big' : offline ? 'offline' : 'failed',
      error: code,
    });
  } finally {
    tasks.delete(key);
    active.delete(key);
    cancelled.delete(key);
    pump();
  }
}

// An upload that stopped because the phone went offline carries on by itself
// once it is back, as on the website.
let watching = false;
function watchNetwork() {
  if (watching) return;
  watching = true;
  NetInfo.addEventListener((state) => {
    if (state.isConnected === false) return;
    const stalled = jobs.filter((j) => j.state === 'offline' && sources.has(j.key) && !active.has(j.key));
    if (!stalled.length) return;
    for (const j of stalled) patch(j.key, { state: 'waiting', error: undefined });
    pump();
  });
}
