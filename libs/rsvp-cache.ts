import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { CommunityEvent, EventRsvp, RsvpStatus } from "../services/events.service";

type Answer = "going" | "interested" | "remove";

const isGoing = (status?: RsvpStatus) => status === "going" || status === "approved";

/**
 * Shows an RSVP everywhere at once, before it is saved: the reader's own
 * answer, the guest list and the numbers on the lists of events. Only for
 * events anyone may join. Resolves to what puts it all back if saving fails,
 * touching nothing but this reader and this event.
 */
export async function showRsvp(client: QueryClient, { eventId, status, wallet }: { eventId: string; status: Answer; wallet: string }): Promise<() => void> {
  const me = wallet.toLowerCase();
  const guestsKey = ["event-rsvps", eventId];
  const isMine = (key: QueryKey) => key[0] === "my-rsvps" && String(key[1]).toLowerCase() === me;
  const isList = (key: QueryKey) => key[0] === "events" || key[0] === "community-events";
  await Promise.all([
    client.cancelQueries({ queryKey: guestsKey, exact: true }),
    client.cancelQueries({ predicate: (query) => isMine(query.queryKey) || isList(query.queryKey) }),
  ]);

  const cache = client.getQueryCache();
  const guestQuery = cache.find({ queryKey: guestsKey, exact: true });
  const guests = client.getQueryData<EventRsvp[]>(guestsKey);
  const guest = guests?.find((row) => row.wallet_address.toLowerCase() === me);
  const mine = client.getQueriesData<Record<string, RsvpStatus>>({ predicate: query => isMine(query.queryKey) });
  const answers = mine.find(([, rows]) => rows)?.[1];
  const known = !!answers || !!guests;
  const before = answers ? answers[eventId] : guest?.status;

  const undo: Array<() => void> = [];
  const next = status === "remove" ? undefined : status;
  for (const [key, rows] of mine) {
    if (!rows) continue;
    const query = cache.find({ queryKey: key, exact: true });
    const { [eventId]: original, ...others } = rows;
    client.setQueryData(key, next ? { ...others, [eventId]: next } : others);
    undo.push(() => {
      const current = client.getQueryData<Record<string, RsvpStatus>>(key);
      if (!current || current[eventId] !== next || cache.find({ queryKey: key, exact: true }) !== query) return;
      const { [eventId]: _old, ...rest } = current;
      client.setQueryData(key, original ? { ...rest, [eventId]: original } : rest);
    });
  }

  // A clamped decrement cannot be reversed by incrementing. Restore each
  // list's own row only while it is still the optimistic version.
  if (known) {
    const going = Number(status === "going") - Number(isGoing(before));
    const interested = Number(status === "interested") - Number(before === "interested");
    const lists = client.getQueriesData<CommunityEvent[]>({ predicate: query => isList(query.queryKey) });
    for (const [key, rows] of lists) {
      if (!Array.isArray(rows)) continue;
      const original = rows.find(row => row.id === eventId);
      if (!original) continue;
      const updated = client.setQueryData<CommunityEvent[]>(key, rows.map(row => row === original
        ? { ...row, going_count: Math.max(0, (row.going_count || 0) + going), interested_count: Math.max(0, (row.interested_count || 0) + interested) }
        : row));
      const optimistic = updated?.find(row => row.id === eventId);
      undo.push(() => {
        const current = client.getQueryData<CommunityEvent[]>(key);
        if (optimistic && Array.isArray(current) && current.includes(optimistic)) {
          client.setQueryData(key, current.map(row => row === optimistic ? original : row));
        }
      });
    }
  }

  client.setQueryData<EventRsvp[]>(guestsKey, (rows) => {
    if (!rows) return rows;
    if (status === "remove") return rows.filter((row) => row.wallet_address.toLowerCase() !== me);
    if (guest) return rows.map((row) => (row.wallet_address.toLowerCase() === me ? { ...row, status } : row));
    return [...rows, { id: `mine-${eventId}`, event_id: eventId, wallet_address: me, status, created_at: new Date().toISOString() }];
  });

  const mineIn = (rows?: EventRsvp[]) => rows?.find(row => row.wallet_address.toLowerCase() === me);
  const optimisticGuest = mineIn(client.getQueryData<EventRsvp[]>(guestsKey));
  return () => {
    undo.forEach(restore => restore());
    const rows = client.getQueryData<EventRsvp[]>(guestsKey);
    if (!guests || !rows || cache.find({ queryKey: guestsKey, exact: true }) !== guestQuery || mineIn(rows) !== optimisticGuest) return;
    const others = rows.filter(row => row.wallet_address.toLowerCase() !== me);
    client.setQueryData(guestsKey, guest ? [...others, guest].sort((a, b) => a.created_at.localeCompare(b.created_at)) : others);
  };
}
