import { useSyncExternalStore } from "react";
import { storage } from "./storage";
import { mirrorDurable, restoreDurable } from "./durable-setting";

/**
 * "Hide my balance": the eye on the menu's wallet chip swaps the number for
 * dots so it isn't on show in public. Saved on this device.
 */
const KEY = "riftn.hideBalance";
const listeners = new Set<() => void>();

let hidden = storage.getBoolean(KEY) ?? false;

export function setBalanceHidden(next: boolean) {
  hidden = next;
  storage.set(KEY, next);
  mirrorDurable(KEY, next);
  listeners.forEach((l) => l());
}

// A choice MMKV lost comes back from its copy on launch (see durable-setting).
export const balanceHiddenRestored = restoreDurable(KEY, "boolean", () => {
  hidden = storage.getBoolean(KEY) ?? false;
  listeners.forEach((l) => l());
});

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useBalanceHidden(): boolean {
  return useSyncExternalStore(subscribe, () => hidden, () => hidden);
}

export const HIDDEN_BALANCE = "••••";
