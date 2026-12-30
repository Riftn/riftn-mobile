import { useSyncExternalStore } from "react";
import { storage } from "./storage";

/**
 * Where the extra "mark all read" button sits, twin of riftn-web's read-button.ts. This phone's
 * own pick comes first; the account keeps the last pick, so a phone that has lost its copy
 * takes that instead of going back to Off.
 */
export type ReadButtonPlace = "off" | "left" | "right" | "move";
export const READ_BUTTON_PLACES: ReadButtonPlace[] = ["off", "left", "right", "move"];
/** Key in the account's `customs`, the same on web. */
export const READ_BUTTON_KEY = "readButton";
const PLACE_KEY = "riftn.readButton";
const SPOT_KEY = "riftn.readButtonSpot";

const listeners = new Set<() => void>();
const changed = new Set<() => void>();
const parse = (raw: unknown) => (READ_BUTTON_PLACES.includes(raw as ReadButtonPlace) ? (raw as ReadButtonPlace) : null);
const saved = () => parse(storage.getString(PLACE_KEY));
const read = (): ReadButtonPlace => saved() ?? "off";
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useReadButtonPlace = () => useSyncExternalStore(subscribe, read, read);

function write(place: ReadButtonPlace) {
  storage.set(PLACE_KEY, place);
  listeners.forEach((listener) => listener());
}

export function setReadButtonPlace(place: ReadButtonPlace) {
  write(place);
  changed.forEach((listener) => listener());
}

/** Hear when the person picks a place, not when the account's is taken over. */
export function onReadButtonPicked(listener: () => void) {
  changed.add(listener);
  return () => { changed.delete(listener); };
}

/** Account value in. True when this phone has a pick the account has never had. */
export function adoptAccountReadButton(customs: Record<string, unknown> | undefined): boolean {
  const account = parse(customs?.[READ_BUTTON_KEY]);
  const here = saved();
  if (account && !here) write(account);
  return !!here && !account;
}

/** This phone's pick as a customs entry; nothing when it has none. */
export function readButtonCustoms(): Record<string, string> {
  const place = saved();
  return place ? { [READ_BUTTON_KEY]: place } : {};
}

/** The spot as a share of the free room, so it survives a turned phone. */
export function readButtonSpot(): { x: number; y: number } {
  try {
    const saved = JSON.parse(storage.getString(SPOT_KEY) || "null");
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return { x: saved.x, y: saved.y };
  } catch { /* Start from the usual place. */ }
  return { x: 1, y: 0.7 };
}
export const saveReadButtonSpot = (x: number, y: number) => storage.set(SPOT_KEY, JSON.stringify({ x, y }));
