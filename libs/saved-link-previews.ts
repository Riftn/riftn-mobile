import { storage } from './storage';

/**
 * Link cards read on earlier launches, kept on the phone. Without them the
 * first post with a link opened on a tall grey picture and then shrank to a
 * small row, on every launch.
 */
const KEY = 'link-previews-v1';
const LIMIT = 150;
/** Long enough for the posts at the top of a feed, short enough for picture links that run out. */
const KEEP_MS = 3 * 24 * 60 * 60_000;

type Saved<T> = { at: number; data: T };

export function createSavedPreviews<T>(now: () => number = Date.now) {
  let rows: Map<string, Saved<T>> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const all = () => {
    if (rows) return rows;
    try {
      rows = new Map(JSON.parse(storage.getString(KEY) || '[]') as [string, Saved<T>][]);
    } catch {
      rows = new Map();
    }
    return rows;
  };

  const write = () => {
    timer = null;
    try { storage.set(KEY, JSON.stringify([...all()])); } catch { /* read again next launch */ }
  };

  const later = () => {
    if (timer) return;
    timer = setTimeout(write, 1500);
    (timer as { unref?: () => void }).unref?.();
  };

  return {
    get(url: string): T | null {
      const row = all().get(url);
      return row && now() - row.at < KEEP_MS ? row.data : null;
    },
    set(url: string, data: T): void {
      const map = all();
      map.delete(url);
      map.set(url, { at: now(), data });
      while (map.size > LIMIT) map.delete(map.keys().next().value as string);
      later();
    },
    delete(url: string): void {
      if (all().delete(url)) later();
    },
    write,
  };
}
