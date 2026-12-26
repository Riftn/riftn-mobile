import { useSyncExternalStore } from "react";

/**
 * Whether Public Chat has its own icon in the visible part of the bottom bar.
 * The bar writes it; the menu reads it so its Messages tile follows the same
 * rule as the bar's envelope: once Public Chat has its own icon, Messages
 * counts direct messages only.
 */
let onBar = false;
const listeners = new Set<() => void>();

export function setPublicChatOnBar(next: boolean) {
  if (next === onBar) return;
  onBar = next;
  listeners.forEach((fn) => fn());
}

export function isPublicChatOnBar() {
  return onBar;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function usePublicChatOnBar() {
  return useSyncExternalStore(subscribe, isPublicChatOnBar, isPublicChatOnBar);
}
