/**
 * The order of the Messages list: chats you pinned first (newest pin on top),
 * then every other chat by its newest message, whatever kind it is. One order
 * for private chats, groups, channels, communities and Public Chat.
 * Kept the same on web (src/lib/chat-list-order.ts) and app (libs/chat-list-order.ts).
 */
export interface ChatOrder {
  /** When you pinned it, in ms. 0 = not pinned. */
  pinnedAt: number;
  /** Its newest message, in ms. 0 = unknown. */
  lastAt: number;
}

export function sortChats<T extends ChatOrder>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => b.pinnedAt - a.pinnedAt || b.lastAt - a.lastAt);
}

/** The first of these times that can be read, in ms (0 when none can). */
export function chatTime(...times: (string | null | undefined)[]): number {
  for (const time of times) {
    const at = time ? Date.parse(time) : NaN;
    if (Number.isFinite(at)) return at;
  }
  return 0;
}

export interface ChatTimeStorage {
  read: (key: string) => string | null | undefined;
  write: (key: string, value: string) => void;
}

/**
 * The newest message time of each group chat, kept on this device per account.
 * Group lines load a moment after the list, so without it every group would
 * jump to its place on each visit. Holds times only, never message text.
 */
export function createChatTimes(storage: ChatTimeStorage) {
  const cache = new Map<string, Record<string, number>>();
  const keyFor = (account: string) => `riftn.chatLastAt:${account.toLowerCase()}`;
  const all = (account: string) => {
    const key = keyFor(account);
    let map = cache.get(key);
    if (!map) {
      map = {};
      try {
        const saved = JSON.parse(storage.read(key) || "null");
        if (saved && typeof saved === "object") map = saved as Record<string, number>;
      } catch { /* unreadable: start fresh */ }
      cache.set(key, map);
    }
    return map;
  };
  return {
    get(account: string | null | undefined, chatId: string): number {
      const at = account ? all(account)[chatId] : 0;
      return Number.isFinite(at) ? at : 0;
    },
    remember(account: string | null | undefined, times: Record<string, string | null | undefined>) {
      if (!account) return;
      const map = all(account);
      let changed = false;
      for (const [chatId, time] of Object.entries(times)) {
        const at = chatTime(time);
        if (!at || map[chatId] === at) continue;
        map[chatId] = at;
        changed = true;
      }
      if (!changed) return;
      try { storage.write(keyFor(account), JSON.stringify(map)); } catch { /* keep in memory */ }
    },
  };
}
