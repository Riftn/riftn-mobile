/**
 * Reminders for an event (Requests 6b2403cc). The host picks how long before
 * the start people hear from us, and can send one by hand. The API does the
 * sending (backend src/event-reminders), so nothing depends on an open tab.
 */
import { apiClient } from './api.client';
import { ensureWalletSession } from './wallet-session';

export type ReminderAudience = 'going' | 'maybe' | 'members';

export interface EventReminders {
  /** Minutes before the start. */
  minutes: number[];
  who: ReminderAudience;
  /** Written by hand and waiting for their time. */
  notes: { id: string; at: string; text?: string; who: ReminderAudience }[];
  /** How many can still be sent by hand today. */
  left: number;
}

export const REMINDER_CHOICES = [10080, 1440, 180, 60, 15] as const;
export const MAX_REMINDERS = 6;
export const MAX_REMINDER_MINUTES = 28 * 24 * 60;
export const MAX_REMINDER_TEXT = 280;
export const DEFAULT_REMINDERS: number[] = [1440, 60];

const path = (eventId: string) => `/events/${encodeURIComponent(eventId)}`;

/** Reaching a private community's members is checked against the signed session; everybody else needs none. */
async function sessionFor(who: ReminderAudience, walletAddress: string) {
  if (who !== 'members') return {};
  const session = await ensureWalletSession(walletAddress.toLowerCase());
  return session ? { walletSession: session.token } : {};
}

export const readReminders = (eventId: string) =>
  apiClient.get<EventReminders>(`${path(eventId)}/reminders`);

export async function saveReminders(eventId: string, walletAddress: string, minutes: number[], who: ReminderAudience) {
  return apiClient.put<EventReminders>(`${path(eventId)}/reminders`, { minutes, who, ...(await sessionFor(who, walletAddress)) });
}

export async function sendReminder(eventId: string, walletAddress: string, input: { text: string; at?: string; who: ReminderAudience }) {
  return apiClient.post<EventReminders & { sent?: number }>(`${path(eventId)}/remind`, { ...input, ...(await sessionFor(input.who, walletAddress)) });
}

export const cancelReminder = (eventId: string, noteId: string) =>
  apiClient.delete<EventReminders>(`${path(eventId)}/remind/${encodeURIComponent(noteId)}`);

/** Whether there is still time to send this one. */
export const inTime = (startsAt: Date | undefined, minutes: number, now = Date.now()) =>
  !startsAt || startsAt.getTime() - minutes * 60_000 > now;

const UNITS = [[10080, 'events.beforeWeeks'], [1440, 'events.beforeDays'], [60, 'events.beforeHours'], [1, 'events.beforeMinutes']] as const;

/** "1 day", "3 hours", "90 min": the biggest unit that is exact. */
export function beforeLabel(minutes: number, t: (key: string, options: { count: number }) => string): string {
  const [size, key] = UNITS.find(([unit]) => minutes % unit === 0) ?? UNITS[3];
  return t(key, { count: minutes / size });
}

/** Tapping a chip: in or out, the longest first, never more than the API keeps. */
export function toggleMinutes(chosen: number[], minutes: number): number[] {
  if (chosen.includes(minutes)) return chosen.filter((m) => m !== minutes);
  if (chosen.length >= MAX_REMINDERS) return chosen;
  return [...chosen, minutes].sort((a, b) => b - a);
}
