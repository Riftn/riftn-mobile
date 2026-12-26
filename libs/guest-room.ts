import { useSyncExternalStore } from "react";

/**
 * The live this phone is a guest on, if any.
 *
 * It lives outside the live viewer: the room must stay up when the viewer
 * underneath closes, and a phone call has to be able to end it.
 */
export interface GuestRoomEntry {
  roomId: string;
  host: string;
  seatId: string;
  wallet: string;
  username?: string | null;
  /** The host asked first, so the seat still has to be taken. */
  invited: boolean;
}

let current: GuestRoomEntry | null = null;
let hangUp: (() => void) | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function openGuestRoom(entry: GuestRoomEntry): void {
  if (current) return;
  current = entry;
  notify();
}

export function closeGuestRoom(): void {
  if (!current) return;
  current = null;
  notify();
}

export const useGuestRoom = (): GuestRoomEntry | null => useSyncExternalStore(subscribe, () => current, () => null);

/** The running camera and microphone link registers how to end itself. */
export function holdGuestLink(stop: () => void): () => void {
  hangUp = stop;
  return () => { if (hangUp === stop) hangUp = null; };
}

/**
 * A call is about to take the camera and microphone. Calls and guest rooms
 * share one engine, so the room has to be off it before the call joins.
 */
export function endGuestLinkForCall(): void {
  const stop = hangUp;
  hangUp = null;
  stop?.();
}
