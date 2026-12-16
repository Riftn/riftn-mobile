/**
 * How many likes a live has had: every tap of the like button or a reaction,
 * by anyone, so a busy room runs into the thousands.
 *
 * The server keeps the total and sends it with each reaction. Your own taps
 * count here the instant you make them, so the number never waits on the
 * network, and the server's total only ever moves it up.
 */
import { useSyncExternalStore } from "react";

const counts = new Map<string, number>();
const points = new Map<string, { x: number; y: number }>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

export function liveLikes(streamId: string | null | undefined): number {
  return (streamId && counts.get(streamId)) || 0;
}

/** The room's total from the server. A late message never takes the number down. */
export function setLiveLikes(streamId: string, total: unknown): void {
  const next = Math.floor(Number(total));
  if (!Number.isFinite(next) || next <= liveLikes(streamId)) return;
  counts.set(streamId, next);
  tell();
}

/**
 * The viewer's own tap, at what it is worth: a badge holder's tap counts its
 * weight (Megalodon 14), the same as the server adds to the room's total.
 */
export function bumpLiveLikes(streamId: string, weight = 1): void {
  const by = Number.isFinite(weight) ? Math.max(1, Math.min(14, Math.floor(weight))) : 1;
  counts.set(streamId, liveLikes(streamId) + by);
  tell();
}

/**
 * Where the counter sits on screen, so the reactions know where to fly to.
 * Null once it leaves the screen.
 */
export function setLikeCounterPoint(streamId: string, point: { x: number; y: number } | null): void {
  const now = points.get(streamId);
  if (!point) {
    if (!now) return;
    points.delete(streamId);
  } else {
    if (now && Math.abs(now.x - point.x) < 1 && Math.abs(now.y - point.y) < 1) return;
    points.set(streamId, point);
  }
  tell();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useLiveLikes(streamId: string | null | undefined): number {
  return useSyncExternalStore(subscribe, () => liveLikes(streamId), () => 0);
}

export function useLikeCounterPoint(streamId: string | null | undefined): { x: number; y: number } | null {
  return useSyncExternalStore(subscribe, () => (streamId && points.get(streamId)) || null, () => null);
}
