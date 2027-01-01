/** A viewer's own switch for effects and entrances over the streams they watch. */
import { useSyncExternalStore } from "react";
import { storage } from "../storage";

const KEY = "riftn:stream-effects";
const heard = new Set<() => void>();
let on: boolean | null = null;

export function streamEffectsOn(): boolean {
  on ??= storage.getString(KEY) !== "off";
  return on;
}

export function setStreamEffects(next: boolean) {
  on = next;
  storage.set(KEY, next ? "on" : "off");
  heard.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};

export const useStreamEffects = () => useSyncExternalStore(subscribe, streamEffectsOn, () => true);
