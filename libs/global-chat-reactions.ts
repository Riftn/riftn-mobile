import { storage } from "./storage";

// The room broadcasts a replacement map, without the message author or an
// event sequence. Only track lines previously confirmed as our own. The first
// snapshot is a baseline, so installing the client doesn't replay old history.
type Entry = { id: string; reactions: string[]; pending: string[] };
type HistoryRow = {
  id?: string; _id?: string; roomId?: string;
  sender?: { address?: string }; senderAddress?: string;
  reactions?: unknown; isDeleted?: boolean; deletedAt?: string;
};
type StorageAdapter = { read(key: string): string | null | undefined; write(key: string, value: string): void };
const limit = 150;

function keys(raw: unknown, me: string): string[] {
  const result = new Set<string>();
  for (const [emoji, actors] of Object.entries(raw ?? {})) {
    if (!Array.isArray(actors)) continue;
    for (const actor of actors) {
      if (typeof actor !== 'string' || !actor.trim() || actor.startsWith('unknown-')) continue;
      const address = actor.toLowerCase();
      if (address !== me) result.add(address + ':' + emoji);
    }
  }
  return [...result].sort();
}

export function createReactionIndex(storage: StorageAdapter) {
  const rooms = new Map<string, ReturnType<typeof open>>();
  function open(me: string, key: string) {
    const listeners = new Set<() => void>();
    let rows: Entry[] = [];
    try {
      const saved = JSON.parse(storage.read(key) || '[]');
      if (Array.isArray(saved)) rows = saved.filter(r => typeof r?.id === 'string' &&
        Array.isArray(r.reactions) && Array.isArray(r.pending) &&
        r.pending.every((p: unknown) => typeof p === 'string')).slice(0, limit);
    } catch { /* Memory only when unavailable. */ }

    function commit(next: Entry[]) {
      rows = next.slice(0, limit);
      try { storage.write(key, JSON.stringify(rows)); } catch { /* Keep this session. */ }
      listeners.forEach(fn => fn());
    }
    function forget(id: string) {
      if (rows.some(r => r.id === id)) commit(rows.filter(r => r.id !== id));
    }
    function update(id: string, raw: unknown, own = false) {
      if (typeof id !== 'string' || !id || id.startsWith('temp-')) return;
      const before = rows.find(r => r.id === id);
      if (!before && !own) return;
      // Do not turn a count-only snapshot into a removal and then replay
      // the same people when the next full snapshot arrives.
      if (Object.values(raw ?? {}).some(value => typeof value === 'number' && value > 0 ||
          Array.isArray(value) && value.some(actor => typeof actor === 'string' && actor.startsWith('unknown-')))) return;
      const reactions = keys(raw, me);
      if (before && reactions.length === before.reactions.length &&
          reactions.every((v, i) => v === before.reactions[i])) return;
      const pending = before ? reactions.filter(v => !before.reactions.includes(v) || before.pending.includes(v)) : [];
      commit([{ id, reactions, pending }, ...rows.filter(r => r.id !== id)]);
    }
    return {
      snapshot: () => rows,
      // A room rejoin only replays the latest window. Check known older lines
      // against one author page, never interpreting an absent hit as deletion.
      historyReceiver(skip: (id: string) => boolean) {
        const candidates = new Map(rows.filter(r => !skip(r.id)).map(r => [r.id, r]));
        if (!candidates.size) return null;
        return (messages: readonly HistoryRow[]) => {
          for (const m of messages) {
            const id = m._id || m.id;
            if (!id || !candidates.has(id) || skip(id) || (m.roomId && m.roomId !== 'global')) continue;
            // A socket update, dismissal or deletion while the page was in
            // flight wins over this potentially older snapshot.
            if (rows.find(r => r.id === id) !== candidates.get(id)) continue;
            if ((m.sender?.address || m.senderAddress)?.toLowerCase() !== me) continue;
            if (m.isDeleted || m.deletedAt) forget(id);
            else if (m.reactions && typeof m.reactions === 'object' && !Array.isArray(m.reactions))
              update(id, m.reactions);
          }
        };
      },
      subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
      observe(id: string, sender: string, reactions: unknown, deleted = false) {
        if (deleted) forget(id);
        else if (sender?.toLowerCase() === me) update(id, reactions, true);
      },
      reaction(id: string, reactions: unknown) { update(id, reactions); },
      forget,
      seen(id: string) {
        if (rows.some(r => r.id === id && r.pending.length))
          commit(rows.map(r => r.id === id ? { ...r, pending: [] } : r));
      },
      valid(id: string, sender: string, reactions: unknown, excluded: (actor: string) => boolean) {
        if (sender?.toLowerCase() !== me) return false;
        const active = keys(reactions, me);
        return rows.find(r => r.id === id)?.pending.some(p => active.includes(p) && !excluded(p.split(':')[0])) ?? false;
      },
    };
  }
  return (account: string | null | undefined, room: string | null) => {
    if (!account || room !== 'global') return null;
    const me = account.toLowerCase();
    const key = 'riftn.chat.reactions.v1.' + room + '.' + me;
    if (!rooms.has(key)) rooms.set(key, open(me, key));
    return rooms.get(key)!;
  };
}

// Message ids start with their creation time, so they also order lines that
// are not loaded. Ids in any other shape never compare as newer.
const messageId = /^[0-9a-f]{24}$/i;
export function isNewerLine(a: string | undefined, b: string | undefined) {
  return !!a && !!b && messageId.test(a) && messageId.test(b) && a.toLowerCase() > b.toLowerCase();
}

/** Where a line outside the loaded stretch sits. */
export function outsidePosition(id: string, first: string | undefined, last: string | undefined, hasNewer: boolean) {
  if (!hasNewer || isNewerLine(first, id)) return 'above';
  return isNewerLine(id, last) ? 'below' : 'unknown';
}

/**
 * The nearest line up with a new reaction. `from` is the last line stepped to:
 * lines older than it wait for their own step even when already on screen.
 */
export function aboveTarget(rows: readonly Entry[], hidden: ReadonlySet<string>, excluded: (actor: string) => boolean,
  position: (id: string) => 'above' | 'visible' | 'below' | 'unknown', seen: (id: string) => void, from?: string | null) {
  let target: string | null = null;
  for (const row of rows) {
    if (!row.pending.length) continue;
    if (hidden.has(row.id) || row.pending.every(p => excluded(p.split(':')[0]))) {
      seen(row.id);
      continue;
    }
    const where = position(row.id);
    const waits = !!from && (row.id === from || isNewerLine(from, row.id));
    if (where === 'visible' && !waits) seen(row.id);
    else if ((where === 'above' || where === 'visible') && (!target || isNewerLine(row.id, target))) target = row.id;
  }
  return target;
}

export const globalReactions = createReactionIndex({
  read: key => storage.getString(key),
  write: (key, value) => storage.set(key, value),
});
