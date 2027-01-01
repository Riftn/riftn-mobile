/**
 * The menu's Favorites tab: the pages someone starred, in their own order.
 * Starts empty. Add from the tab's Edit (a + on every page) or by holding any
 * icon and dropping it on the star. A page stays in its own tab too.
 *
 * Saved on the device and in the account's preference blob under
 * `menuFavorites`, the same key and shape as riftn-web lib/menu-favorites:
 * an array of navOrder ids.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { saveAccountPrefs } from "./feed-interests";
import { liveNavId } from "./navOrder";

export const MENU_FAVORITES_PREF_KEY = "menuFavorites";
const STORAGE_KEY = "dehub.menuFavorites";
const EMPTY: readonly string[] = Object.freeze([]);
const MAX = 60;

export function sanitiseMenuFavorites(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return EMPTY;
  const out: string[] = [];
  for (const raw of value) {
    const id = typeof raw === "string" ? liveNavId(raw) : raw;
    if (typeof id !== "string" || !id || id.length > 80 || out.includes(id)) continue;
    out.push(id);
    if (out.length >= MAX) break;
  }
  return out.length ? out : EMPTY;
}

let state: readonly string[] = EMPTY;
let loaded = false;
let touched = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function load() {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      if (!raw || touched) return;
      state = sanitiseMenuFavorites(JSON.parse(raw));
      emit();
    })
    .catch(() => { /* starts empty */ });
}

function subscribe(fn: () => void) {
  load();
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getMenuFavorites(): readonly string[] {
  load();
  return state;
}

export function useMenuFavorites(): readonly string[] {
  return useSyncExternalStore(subscribe, getMenuFavorites, () => EMPTY);
}

/** Device copy only; `saveMenuFavorites` also pushes to the account. */
export function writeMenuFavorites(ids: readonly string[]) {
  touched = true;
  const clean = sanitiseMenuFavorites(ids);
  if (JSON.stringify(clean) !== JSON.stringify(state)) {
    state = clean;
    emit();
  }
  (clean.length
    ? AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
    : AsyncStorage.removeItem(STORAGE_KEY)
  ).catch(() => { /* best effort */ });
}

export function saveMenuFavorites(ids: readonly string[], wallet?: string | null) {
  writeMenuFavorites(ids);
  if (wallet) saveAccountPrefs(wallet, { [MENU_FAVORITES_PREF_KEY]: [...getMenuFavorites()] }).catch(() => { /* the device copy stands */ });
}

/** Add (to the end) or take off one page. */
export function toggleMenuFavorite(id: string, wallet?: string | null, on?: boolean): boolean {
  const ids = getMenuFavorites();
  const has = ids.includes(id);
  const want = on ?? !has;
  if (want === has) return false;
  saveMenuFavorites(want ? [...ids, id] : ids.filter((x) => x !== id), wallet);
  return true;
}
