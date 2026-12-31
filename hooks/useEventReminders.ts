import { useQuery } from "@tanstack/react-query";
import { readReminders } from "../libs/event-reminders";

export const eventRemindersKey = (eventId: string | undefined) => ["event-reminders", eventId];

/** Only a host may read them, so ask only for one. */
export function useEventReminders(eventId: string | undefined, host: boolean) {
  return useQuery({
    queryKey: eventRemindersKey(eventId),
    enabled: !!eventId && host,
    staleTime: 30_000,
    retry: 1,
    queryFn: () => readReminders(eventId!),
  });
}
