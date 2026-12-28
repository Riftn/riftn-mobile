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

  const guests = client.getQueryData<EventRsvp[]>(guestsKey);
  const guest = guests?.find((row) => row.wallet_address.toLowerCase() === me);
  const answers = client.getQueriesData<Record<string, RsvpStatus>>({ predicate: (query) => isMine(query.queryKey) }).find(([, rows]) => rows)?.[1];
  const known = !!answers || !!guests;
  const before = answers ? answers[eventId] : guest?.status;

  const setMine = (next?: RsvpStatus) =>
    client.setQueriesData<Record<string, RsvpStatus>>({ predicate: (query) => isMine(query.queryKey) }, (rows) => {
      if (!rows) return rows;
      const { [eventId]: _old, ...others } = rows;
      return next ? { ...others, [eventId]: next } : others;
    });
  // Without the old answer there is no telling whether the number should move.
  const move = (by: 1 | -1) => {
    if (!known) return;
    const going = by * (Number(status === "going") - Number(isGoing(before)));
    const interested = by * (Number(status === "interested") - Number(before === "interested"));
    client.setQueriesData<CommunityEvent[]>({ predicate: (query) => isList(query.queryKey) }, (rows) =>
      Array.isArray(rows)
        ? rows.map((row) => row.id === eventId
          ? { ...row, going_count: Math.max(0, (row.going_count || 0) + going), interested_count: Math.max(0, (row.interested_count || 0) + interested) }
          : row)
        : rows);
  };

  setMine(status === "remove" ? undefined : status);
  move(1);
  client.setQueryData<EventRsvp[]>(guestsKey, (rows) => {
    if (!rows) return rows;
    if (status === "remove") return rows.filter((row) => row.wallet_address.toLowerCase() !== me);
    if (guest) return rows.map((row) => (row.wallet_address.toLowerCase() === me ? { ...row, status } : row));
    return [...rows, { id: `mine-${eventId}`, event_id: eventId, wallet_address: me, status, created_at: new Date().toISOString() }];
  });

  return () => {
    setMine(before);
    move(-1);
    client.setQueryData<EventRsvp[]>(guestsKey, (rows) => {
      const others = rows?.filter((row) => row.wallet_address.toLowerCase() !== me);
      return others && guest ? [...others, guest].sort((a, b) => a.created_at.localeCompare(b.created_at)) : others;
    });
  };
}
