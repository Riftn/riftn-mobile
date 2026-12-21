import { storage } from "./storage";

// The room broadcasts a replacement map, without the message author or an
// event sequence. Only track lines previously confirmed as our own. The first
// snapshot is a baseline, so installing the client doesn't replay old history.
type Entry = { id: string; reactions: string[]; pending: string[] };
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

export function aboveTarget(rows: readonly Entry[], hidden: ReadonlySet<string>, excluded: (actor: string) => boolean,
  position: (id: string) => 'above' | 'visible' | 'below' | 'unknown', seen: (id: string) => void) {
  let target: string | null = null;
  for (const row of rows) {
    if (!row.pending.length) continue;
    if (hidden.has(row.id) || row.pending.every(p => excluded(p.split(':')[0]))) {
      seen(row.id);
      continue;
    }
    const where = position(row.id);
    if (where === 'visible') seen(row.id);
    if (where === 'above' && !target) target = row.id;
  }
  return target;
}

export const globalReactions = createReactionIndex({
  read: key => storage.getString(key),
  write: (key, value) => storage.set(key, value),
});
