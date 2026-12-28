/** Bounded, account-scoped public chat history. Shared with mobile. */
export interface PublicChatUnreadMessage {
  id: string;
  createdAt: string;
  sender: string;
  excluded?: boolean;
}

interface ReadState {
  readAt: number;
  unread: Map<string, number>;
}

export function createPublicChatUnreadStore(storage: {
  read: (key: string) => string | null | undefined;
  write: (key: string, value: string) => void;
}) {
  const accounts = new Map<string, ReadState>();
  const synced = new Set<string>();
  const listeners = new Set<() => void>();
  const keyFor = (account: string) => `dehub_public_chat_unread:${account.toLowerCase()}`;
  const emit = () => listeners.forEach((listener) => listener());

  function stateFor(account: string): ReadState {
    const key = account.toLowerCase();
    const cached = accounts.get(key);
    if (cached) return cached;
    const state: ReadState = { readAt: 0, unread: new Map() };
    try {
      const saved = JSON.parse(storage.read(keyFor(key)) || 'null');
      if (saved && Number.isFinite(saved.readAt) && saved.readAt >= 0) {
        state.readAt = saved.readAt;
        if (Array.isArray(saved.unread)) {
          for (const entry of saved.unread.slice(-100)) {
            if (Array.isArray(entry) && typeof entry[0] === 'string'
              && Number.isFinite(entry[1]) && entry[1] > state.readAt) {
              state.unread.set(entry[0], entry[1]);
            }
          }
        }
      }
    } catch { /* unavailable or stale storage; keep this session working */ }
    accounts.set(key, state);
    return state;
  }

  function save(account: string, state: ReadState) {
    try {
      storage.write(keyFor(account), JSON.stringify({ readAt: state.readAt, unread: [...state.unread] }));
    } catch { /* keep the in-memory count when storage is unavailable */ }
    emit();
  }

  function catchUp(account: string, at: number) {
    if (!account || !Number.isFinite(at) || at <= 0) return false;
    const state = stateFor(account);
    let changed = false;
    if (at > state.readAt) { state.readAt = at; changed = true; }
    for (const [id, when] of state.unread) {
      if (when <= at) { state.unread.delete(id); changed = true; }
    }
    if (changed) save(account, state);
    return changed;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    count(account: string) {
      return account ? stateFor(account).unread.size : 0;
    },
    hasSynced(account: string) {
      return synced.has(account.toLowerCase());
    },
    syncReadPosition(account: string, at: number | null | undefined, startedAt: number) {
      if (!account) return;
      const key = account.toLowerCase();
      const verified = synced.has(key);
      const resolved = at === null || (typeof at === 'number' && Number.isFinite(at) && at > 0);
      if (!resolved) return;
      synced.add(key);
      // A confirmed missing bookmark opens at the latest line in the room.
      // Discard history replayed at startup once, preserving new live lines.
      const position = at === null && !verified ? startedAt : at;
      const changed = typeof position === 'number' && catchUp(key, position);
      if (!verified && !changed) emit();
    },
    record(account: string, message: PublicChatUnreadMessage): boolean {
      if (!account || !message.id || message.excluded
        || message.sender.toLowerCase() === account.toLowerCase()) return false;
      const at = Date.parse(message.createdAt);
      const state = stateFor(account);
      if (!Number.isFinite(at) || at <= state.readAt || state.unread.has(message.id)) return false;
      state.unread.set(message.id, at);
      // Every badge renders 99+ above this point; retain the newest window.
      if (state.unread.size > 100) {
        state.unread = new Map([...state.unread].sort((a, b) => a[1] - b[1]).slice(-100));
      }
      save(account, state);
      return true;
    },
    /** A line taken down is nothing left to read. */
    forget(account: string, id: string) {
      if (!account || !id) return;
      const state = stateFor(account);
      if (state.unread.delete(id)) save(account, state);
    },
    markRead(account: string, at = Date.now()) {
      if (!account) return;
      const state = stateFor(account);
      state.readAt = Math.max(state.readAt, at, ...state.unread.values());
      state.unread.clear();
      save(account, state);
    },
    /**
     * The server's "read up to here" for Public Chat (shared by every device).
     * Lines at or before it were read somewhere else, so they leave the count;
     * newer ones stay. Without this the list counted every line since this
     * device last opened the room, while the room itself counted from the
     * shared spot (97 on the row, 19 inside).
     */
    catchUp,
    refresh() {
      accounts.clear();
      emit();
    },
  };
}
