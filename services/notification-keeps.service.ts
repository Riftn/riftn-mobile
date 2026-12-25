import { apiClient } from "../libs/api.client";
import type { NotificationItem } from "./user.service";

/**
 * A notification put aside: in For later until Done (`kept`), waiting for a
 * reminder (`remindAt`), or both. `remindedAt` means the reminder went off and
 * the row is back at the top; `alert` that it has not been looked at yet.
 */
export interface NotificationKeep {
  id: string;
  /** Every row the list showed as that one line. */
  ids: string[];
  kept: boolean;
  remindAt: string | null;
  remindedAt: string | null;
  alert: boolean;
  createdAt: string;
}

export interface NotificationKeepChange {
  id: string;
  ids: string[];
  kept?: boolean;
  /** An ISO time, or null to cancel the reminder. */
  remindAt?: string | null;
  /** The reminder's push, in the reader's language. */
  pushTitle?: string;
  label?: string;
}

const AUTHED = { isAuthRequired: true } as const;

export function getNotificationKeeps() {
  return apiClient.get<{ items: NotificationKeep[]; rows: NotificationItem[] }>("/notification/keeps", AUTHED);
}

export function saveNotificationKeep(change: NotificationKeepChange) {
  return apiClient.post<{ item: NotificationKeep | null }>("/notification/keeps", change, AUTHED);
}

export function finishNotificationKeep(id: string) {
  return apiClient.delete<{ done: true }>(`/notification/keeps/${encodeURIComponent(id)}`, AUTHED);
}
