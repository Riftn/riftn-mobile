import { storage } from "./storage";
import { getNotifications, type NotificationItem } from "../services/user.service";
import { countCustomUnread, fetchCustomNotifications } from "./custom-notifications";
import { apiClient } from "./api.client";

/**
 * The notifications list as last painted, per account, kept on disk.
 *
 * The bell drawer used to keep its last list only in memory, so the first open
 * after every app start showed skeleton rows until the API and Supabase both
 * answered (1-3s on a phone). The list is now read back synchronously from
 * MMKV, painted at once, and refreshed in the background. A warm-up fetch on
 * app start and on new unread counts keeps it current before the bell is tapped.
 */

export type NotificationSnapshot = {
  wallet: string;
  notifications: NotificationItem[];
  countsSource: NotificationItem[];
  savedAt: number;
};

export type NotificationFirstPage = {
  api: NotificationItem[];
  nextCursor?: string | null;
  custom: NotificationItem[];
};

const countsInFlight = new Map<string, symbol>();

// The API total already includes reminders. Only custom rows live outside it.
// A slower request from another screen must never overwrite a fresher count.
export async function unreadTotal(wallet: string): Promise<number | null> {
  const key = wallet.toLowerCase();
  const ticket = Symbol();
  countsInFlight.set(key, ticket);
  try {
    while (countsInFlight.get(key) === ticket) {
      await markAllReadSettled(wallet);
      if (countsInFlight.get(key) !== ticket) break;
      const marked = markAllReadCount(wallet);
      const [data, custom] = await Promise.all([
        apiClient.get<{ total: number }>("/notification/unread-count", { isAuthRequired: true }),
        countCustomUnread(wallet),
      ]);
      if (countsInFlight.get(key) !== ticket) break;
      if (marked !== markAllReadCount(wallet)) continue;
      if (!Number.isSafeInteger(data.total) || data.total < 0) throw new Error("Missing unread total");
      return data.total + custom;
    }
    return null;
  } finally {
    if (countsInFlight.get(key) === ticket) countsInFlight.delete(key);
  }
}

const VERSION = 1;
/** Rows kept on disk. A first screen shows about eight; the rest load on scroll. */
export const SNAPSHOT_ROWS = 40;
/** A warm-up within this window of the last one is skipped. */
const PREFETCH_FRESH_MS = 20_000;

const key = (wallet: string) => `notif-list:v${VERSION}:${wallet.toLowerCase()}`;

let memory: NotificationSnapshot | null = null;
// A new reaction can update an existing group without changing its id.
const rowVersion = (n: NotificationItem) =>
  JSON.stringify([n._id, n.createdAt, n.updatedAt, n.aggregatedCount ?? 1]);

const confirmed = new Map<string, Set<string>>();
const writes = new Map<string, Promise<void>>();
const marks = new Map<string, number>();
let inflight: { wallet: string; startedAt: number; id: symbol; promise: Promise<NotificationFirstPage | null> } | null = null;

const sameWallet = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** API rows plus the Supabase-side rows, newest first, as the screen lists them. */
export function mergeFirstPage(api: NotificationItem[], custom: NotificationItem[]): NotificationItem[] {
  if (!custom.length) return api;
  // Each date is parsed once, not twice per comparison; same order as before.
  return [...api, ...custom]
    .map((row) => ({ row, at: new Date(row.createdAt).getTime() }))
    .sort((a, b) => b.at - a.at)
    .map((entry) => entry.row);
}

export function readNotificationSnapshot(wallet: string | null | undefined): NotificationSnapshot | null {
  if (!wallet) return null;
  if (memory && sameWallet(memory.wallet, wallet)) return memory;
  const queued = diskWrites.get(wallet.toLowerCase());
  if (queued) return queued.snapshot;
  try {
    const raw = storage.getString(key(wallet));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NotificationSnapshot;
    if (!Array.isArray(parsed?.notifications) || !Array.isArray(parsed?.countsSource)) return null;
    memory = { ...parsed, wallet };
    return memory;
  } catch {
    return null;
  }
}

const diskWrites = new Map<string, { timer: ReturnType<typeof setTimeout>; snapshot: NotificationSnapshot }>();

function cancelDiskWrite(wallet: string) {
  const account = wallet.toLowerCase();
  const timer = diskWrites.get(account)?.timer;
  if (timer !== undefined) clearTimeout(timer);
  diskWrites.delete(account);
}

/**
 * Memory is updated at once (a reopen in the same session gets every row the
 * screen had); the disk copy is trimmed and written a moment later, so a burst
 * of mark-read taps costs one write.
 */
export function writeNotificationSnapshot(
  wallet: string | null | undefined,
  notifications: NotificationItem[],
  countsSource: NotificationItem[],
): void {
  if (!wallet) return;
  // A list painted after a warm-up began supersedes its older result.
  if (inflight && sameWallet(inflight.wallet, wallet) && memory?.notifications !== notifications) {
    inflight = null;
  }
  storeSnapshot(wallet, notifications, countsSource);
}

// Updating read flags on cached rows must not supersede a waiting refresh.
function storeSnapshot(wallet: string, notifications: NotificationItem[], countsSource: NotificationItem[]) {
  memory = { wallet, notifications, countsSource, savedAt: Date.now() };
  const snapshot = memory;
  cancelDiskWrite(wallet);
  const account = wallet.toLowerCase();
  const timer = setTimeout(() => {
    diskWrites.delete(account);
    try {
      storage.set(
        key(snapshot.wallet),
        JSON.stringify({
          ...snapshot,
          notifications: snapshot.notifications.slice(0, SNAPSHOT_ROWS),
          countsSource: snapshot.countsSource.slice(0, SNAPSHOT_ROWS),
        }),
      );
    } catch {
      // Disk full or unwritable: the in-memory copy still serves this session.
    }
  }, 400);
  diskWrites.set(account, { timer, snapshot });
}

/** A successful clear invalidates both the saved list and any earlier warm-up. */
export function invalidateNotificationSnapshot(wallet: string): void {
  if (inflight && sameWallet(inflight.wallet, wallet)) inflight = null;
  if (memory && sameWallet(memory.wallet, wallet)) {
    memory = null;
  }
  cancelDiskWrite(wallet);
  try {
    storage.delete(key(wallet));
  } catch {
    // The next fetch still reads the authoritative server list.
  }
}

// Keep only known ids. The next poll can be stale and genuinely new rows
// can share a timestamp with the last one on screen.
export function noteMarkedAllRead(
  wallet: string | null | undefined,
  onScreen: NotificationItem[],
  pending: Promise<unknown> | null,
): void {
  if (!wallet) return;
  const account = wallet.toLowerCase();
  marks.set(account, (marks.get(account) ?? 0) + 1);
  const confirm = () => {
    const ids = confirmed.get(account) ?? new Set<string>();
    for (const n of onScreen) if (n._id) ids.add(rowVersion(n));
    while (ids.size > 2000) ids.delete(ids.values().next().value!);
    confirmed.set(account, ids);
    if (memory && sameWallet(memory.wallet, wallet)) {
      storeSnapshot(wallet, applyMarkedAllRead(wallet, memory.notifications),
        applyMarkedAllRead(wallet, memory.countsSource));
    }
  };
  if (!pending) return confirm();

  // Wait for both sources, but only confirm the rows of successful writes.
  // The caller reports failures. A failed write must never reach disk as read.
  const settled = Promise.all([writes.get(account), pending.then(confirm, () => undefined)]).then(() => {
    if (writes.get(account) === settled) writes.delete(account);
  });
  writes.set(account, settled);
}

/** Goes up with every "mark all as read": a count asked for before it is out of date. */
export function markAllReadCount(wallet: string | null | undefined): number {
  return (wallet && marks.get(wallet.toLowerCase())) || 0;
}

export function markAllReadSettled(wallet: string | null | undefined): Promise<void> | null {
  return wallet ? writes.get(wallet.toLowerCase()) ?? null : null;
}

export function applyMarkedAllRead<T extends NotificationItem>(wallet: string | null | undefined, rows: T[]): T[] {
  const ids = wallet && confirmed.get(wallet.toLowerCase());
  if (!ids || !rows.some(n => !n.read && ids.has(rowVersion(n)))) return rows;
  return rows.map(n => !n.read && ids.has(rowVersion(n)) ? { ...n, read: true } : n);
}

/** A first-page fetch already on its way for this account, if one started recently. */
export function takeInflightFirstPage(wallet: string | null | undefined): Promise<NotificationFirstPage | null> | null {
  if (!inflight || !sameWallet(inflight.wallet, wallet)) return null;
  if (Date.now() - inflight.startedAt > 8_000) return null;
  return inflight.promise;
}

/**
 * Fetch the unfiltered first page (API + Supabase rows) and store it as the
 * snapshot. Deduped: a second call while one is running shares it, and a call
 * soon after a fresh snapshot does nothing.
 */
export function prefetchNotifications(
  wallet: string | null | undefined,
  opts?: { force?: boolean },
): Promise<NotificationFirstPage | null> {
  if (!wallet) return Promise.resolve(null);
  const running = takeInflightFirstPage(wallet);
  if (running) return running;
  if (!opts?.force && memory && sameWallet(memory.wallet, wallet) && Date.now() - memory.savedAt < PREFETCH_FRESH_MS) {
    return Promise.resolve(null);
  }
  const startedAt = Date.now();
  const id = Symbol();
  const promise: Promise<NotificationFirstPage | null> = (async () => {
    try {
      await markAllReadSettled(wallet);
      const [res, custom]: any = await Promise.all([
        // Same page size as the screen (15), so its page 2 starts where this ends.
        getNotifications({ unreadOnly: false, page: 1, limit: 15, cursor: "start" }),
        fetchCustomNotifications(wallet).catch(() => []),
      ]);
      if (inflight?.id !== id) return null;
      const api: NotificationItem[] = applyMarkedAllRead(wallet, res?.data?.result || res?.result || []);
      const merged = mergeFirstPage(api, applyMarkedAllRead(wallet, custom));
      storeSnapshot(wallet, merged, merged);
      return { api, nextCursor: (res?.data ?? res)?.nextCursor, custom: applyMarkedAllRead(wallet, custom) };
    } catch {
      return null;
    } finally {
      if (inflight?.id === id) inflight = null;
    }
  })();
  inflight = { wallet, startedAt, id, promise };
  return promise;
}

/** Test hook. */
export function __resetNotificationsCache(): void {
  countsInFlight.clear();
  memory = null;
  inflight = null;
  confirmed.clear();
  writes.clear();
  for (const { timer } of diskWrites.values()) clearTimeout(timer);
  diskWrites.clear();
}
