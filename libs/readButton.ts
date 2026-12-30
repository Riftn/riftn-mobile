import { useSyncExternalStore } from "react";
import { storage } from "./storage";

/** Where the extra "mark all read" button sits, twin of riftn-web's ThumbReadButton. Kept on this phone. */
export type ReadButtonPlace = "off" | "left" | "right" | "move";
export const READ_BUTTON_PLACES: ReadButtonPlace[] = ["off", "left", "right", "move"];
const PLACE_KEY = "riftn.readButton";
const SPOT_KEY = "riftn.readButtonSpot";

const listeners = new Set<() => void>();
const read = (): ReadButtonPlace => {
  const saved = storage.getString(PLACE_KEY) as ReadButtonPlace | undefined;
  return saved && READ_BUTTON_PLACES.includes(saved) ? saved : "off";
};
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useReadButtonPlace = () => useSyncExternalStore(subscribe, read, read);

export function setReadButtonPlace(place: ReadButtonPlace) {
  storage.set(PLACE_KEY, place);
  listeners.forEach((listener) => listener());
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
