/**
 * Public chat alerts — the preference
 * ===================================
 * Whether the platform chat may interrupt you while you are somewhere else,
 * and how often it is allowed to at most.
 *
 * Mirrors web's `src/lib/public-chat-alerts.ts` down to the storage key names,
 * so the two clients mean the same thing by the same setting.
 *
 * On by default while the room is quiet, with a saved opt-out taking priority.
 * The rate limit counts cards rather than messages, so busy stretches arrive
 * together instead of filling the notification tray.
 *
 * MMKV, like libs/auto-translate-setting: the alert engine reads this inside a
 * socket handler that has to decide before the next message lands.
 *
 * @module libs/public-chat-alerts
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { storage } from './storage';

/** Web's key names — see dehubweb src/lib/public-chat-alerts.ts. */
const ENABLED_KEY = 'dehub_public_chat_alerts';
const RATE_KEY = 'dehub_public_chat_alerts_per_hour';

/** New readers hear from the room unless they turn its alerts off. */
export const PUBLIC_CHAT_DEFAULT_ENABLED = true;

/** Highest number of cards an hour a reader may ask public chat for. */
export const PUBLIC_CHAT_MAX_PER_HOUR = 69;

/** Lowest — "one an hour", not "none": off is what the switch is for. */
export const PUBLIC_CHAT_MIN_PER_HOUR = 1;

/**
 * Six an hour: often enough that a conversation you care about reaches you
 * within ten minutes, rare enough that a busy evening cannot fill the tray.
 */
export const PUBLIC_CHAT_DEFAULT_PER_HOUR = 6;

/** The channel name the hourly budget is booked against. */
export const PUBLIC_CHAT_ALLOWANCE_CHANNEL = 'public-chat';

type Listener = () => void;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* a broken subscriber must not stop the others hearing about it */
    }
  });
}

export function publicChatAlertsEnabled(): boolean {
  try {
    const raw = storage.getString(ENABLED_KEY);
    return raw === undefined ? PUBLIC_CHAT_DEFAULT_ENABLED : raw === 'true';
  } catch {
    return PUBLIC_CHAT_DEFAULT_ENABLED;
  }
}

/** Clamp anything — a stored string, a value synced from another device. */
export function normalisePerHour(value: unknown): number {
  const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return PUBLIC_CHAT_DEFAULT_PER_HOUR;
  return Math.min(PUBLIC_CHAT_MAX_PER_HOUR, Math.max(PUBLIC_CHAT_MIN_PER_HOUR, Math.round(n)));
}

export function publicChatAlertsPerHour(): number {
  try {
    const raw = storage.getString(RATE_KEY);
    if (raw === undefined) return PUBLIC_CHAT_DEFAULT_PER_HOUR;
    return normalisePerHour(raw);
  } catch {
    return PUBLIC_CHAT_DEFAULT_PER_HOUR;
  }
}

let changedAt = 0;
/** When the reader last changed a setting on this phone, this session. */
export const publicChatAlertsChangedAt = () => changedAt;

export function setPublicChatAlertsEnabled(value: boolean, byReader = false) {
  if (byReader) changedAt = Date.now();
  try {
    storage.set(ENABLED_KEY, String(value));
  } catch {
    /* storage disabled; the choice applies for this session only */
  }
  emit();
}

export function setPublicChatAlertsPerHour(value: number, byReader = false) {
  if (byReader) changedAt = Date.now();
  try {
    storage.set(RATE_KEY, String(normalisePerHour(value)));
  } catch {
    /* as above */
  }
  emit();
}

// The call sheet can cover a focused chat page. Both pause alerts, but
// only the foreground surface may mark visible reactions as seen.
const readers = new Map<symbol, 'call' | 'page'>();

export function setPublicChatOpen(open: boolean, reader: symbol, inCall = false) {
  if (open) readers.set(reader, inCall ? 'call' : 'page');
  else if (!readers.delete(reader)) return;
  emit();
}

export function isPublicChatOpen(): boolean {
  return readers.size > 0;
}

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePublicChatReader(reader: symbol) {
  return useSyncExternalStore(subscribe, () =>
    readers.has(reader) && (readers.get(reader) === 'call' || !Array.from(readers.values()).includes('call')),
  );
}

function useAlertsStore<T>(read: () => T): T {
  const [value, setValue] = useState<T>(read);
  const sync = useCallback(() => setValue(read()), [read]);

  useEffect(() => {
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, [sync]);

  return value;
}

export function usePublicChatAlertsEnabled(): boolean {
  return useAlertsStore(publicChatAlertsEnabled);
}

export function usePublicChatAlertsPerHour(): number {
  return useAlertsStore(publicChatAlertsPerHour);
}

export function usePublicChatOpen(): boolean {
  return useAlertsStore(isPublicChatOpen);
}
