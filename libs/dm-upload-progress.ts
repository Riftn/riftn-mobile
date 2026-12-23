import { useSyncExternalStore } from "react";

/*
 * How far each outgoing DM attachment has got, keyed by the line's temp id.
 * Kept out of the DM store so a progress tick repaints only the photo it
 * belongs to, not the whole thread.
 */
const progress = new Map<string, number>();
const aborts = new Map<string, { current: boolean }>();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function beginDmUpload(key: string): void {
  const previous = aborts.get(key);
  if (previous) previous.current = true;
  aborts.set(key, { current: false });
  progress.set(key, 0);
  emit();
}

export function setDmUploadProgress(key: string, percent: number): void {
  const next = Math.max(0, Math.min(100, Math.round(percent)));
  if (!progress.has(key) || progress.get(key) === next) return;
  progress.set(key, next);
  emit();
}

export function endDmUpload(key: string): void {
  aborts.delete(key);
  if (!progress.delete(key)) return;
  emit();
}

/** The X on a sending photo. The upload then rejects with an AbortError. */
export function cancelDmUpload(key: string): void {
  const ref = aborts.get(key);
  if (ref) ref.current = true;
}

export function isDmUploadCancelled(key: string): boolean {
  return !!aborts.get(key)?.current;
}

export function isUploadAbort(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === "AbortError";
}

/** Progress and cancel hooks for one upload, for uploadDmMedia. */
export function dmUploadTracking(key: string): { onProgress?: (fraction: number) => void; abortRef?: { current: boolean } } {
  const abortRef = aborts.get(key);
  if (!abortRef) return {};
  return { abortRef, onProgress: (fraction) => setDmUploadProgress(key, fraction * 100) };
}

/** Percent sent for this line, or null when no upload is running for it. */
export function useDmUploadProgress(key: string | undefined): number | null {
  return useSyncExternalStore(subscribe, () => (key ? progress.get(key) ?? null : null), () => null);
}
