/**
 * Small previews for photos and videos in My Files.
 *
 * Photos: a short-lived signed link from /files/:id/download?inline=1
 * (cached 10 minutes, the link lasts 15). Videos: one frame pulled from that
 * link, kept on disk for the session. Four at a time, so a folder of 200
 * photos does not fire 200 calls at once.
 */
import * as VideoThumbnails from "expo-video-thumbnails";
import { driveApi } from "../services/drive.service";

const TTL_MS = 10 * 60 * 1000;
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const PARALLEL = 4;

type Hit = { uri: string | null; at: number; forever?: boolean };
const cache = new Map<string, Hit>();
const waiting = new Map<string, Promise<string | null>>();
const queue: Array<() => void> = [];
let running = 0;

export function canThumb(file: { id?: string; kind: string; size?: number; trashedAt?: string | null }): boolean {
  if (!file.id || file.trashedAt) return false;
  if (file.kind === "image") return !file.size || file.size <= MAX_IMAGE_BYTES;
  return file.kind === "video";
}

export function cachedThumb(id: string): string | null | undefined {
  const hit = cache.get(id);
  if (!hit) return undefined;
  return hit.forever || Date.now() - hit.at < TTL_MS ? hit.uri : undefined;
}

function pump() {
  while (running < PARALLEL && queue.length) {
    running += 1;
    queue.shift()!();
  }
}

async function fetchThumb(id: string, kind: string): Promise<Hit> {
  const { url } = await driveApi.download(id, true);
  if (!url) return { uri: null, at: Date.now() };
  if (kind !== "video") return { uri: url, at: Date.now() };
  const shot = await VideoThumbnails.getThumbnailAsync(url, { time: 1000, quality: 0.5 })
    .catch(() => VideoThumbnails.getThumbnailAsync(url, { time: 0, quality: 0.5 }));
  // A local frame file never expires, unlike the signed link.
  return { uri: shot.uri, at: Date.now(), forever: true };
}

export function thumbFor(id: string, kind: string): Promise<string | null> {
  const known = cachedThumb(id);
  if (known !== undefined) return Promise.resolve(known);
  const pending = waiting.get(id);
  if (pending) return pending;
  const p = new Promise<string | null>((resolve) => {
    queue.push(() => {
      fetchThumb(id, kind)
        .catch((): Hit => ({ uri: null, at: Date.now() }))
        .then((hit) => {
          cache.set(id, hit);
          waiting.delete(id);
          running -= 1;
          resolve(hit.uri);
          pump();
        });
    });
    pump();
  });
  waiting.set(id, p);
  return p;
}
