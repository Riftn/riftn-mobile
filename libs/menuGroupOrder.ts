/**
 * The order of the menu drawer's tabs (Main, Create, Discover, Money, Riftn).
 * Hold a tab in the drawer's top bar and drag it along the bar to move it.
 * Favorites always stays first.
 *
 * Saved on the device and in the account's preference blob under
 * `menuGroupOrder`, the same key and shape as riftn-web lib/menu-group-order:
 * an array of group ids. Groups it doesn't name keep their default place
 * after the ones it does.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { saveAccountPrefs } from "./feed-interests";
import { isMenuGroupId } from "./menuGroupMoves";
import type { HomeMenuGroupId } from "./menuGroups";

export const MENU_GROUP_ORDER_PREF_KEY = "menuGroupOrder";

const STORAGE_KEY = "dehub.menuGroupOrder";
const EMPTY: readonly HomeMenuGroupId[] = Object.freeze([]);

export function sanitiseMenuGroupOrder(value: unknown): readonly HomeMenuGroupId[] {
  if (!Array.isArray(value)) return EMPTY;
  const out: HomeMenuGroupId[] = [];
  for (const id of value) {
    if (isMenuGroupId(id) && !out.includes(id)) out.push(id);
  }
  return out.length ? out : EMPTY;
}

let state: readonly HomeMenuGroupId[] = EMPTY;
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
      state = sanitiseMenuGroupOrder(JSON.parse(raw));
      emit();
    })
    .catch(() => { /* default order */ });
}

function subscribe(fn: () => void) {
  load();
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getMenuGroupOrder(): readonly HomeMenuGroupId[] {
  load();
  return state;
}

export function useMenuGroupOrder(): readonly HomeMenuGroupId[] {
  return useSyncExternalStore(subscribe, getMenuGroupOrder, () => EMPTY);
}

/** Device copy only; `saveMenuGroupOrder` also pushes to the account. */
export function writeMenuGroupOrder(ids: readonly string[]) {
  touched = true;
  const clean = sanitiseMenuGroupOrder(ids);
  if (JSON.stringify(clean) !== JSON.stringify(state)) {
    state = clean;
    emit();
  }
  (clean.length
    ? AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
    : AsyncStorage.removeItem(STORAGE_KEY)
  ).catch(() => { /* best effort */ });
}

export function saveMenuGroupOrder(ids: readonly string[], wallet?: string | null) {
  writeMenuGroupOrder(ids);
  if (wallet) saveAccountPrefs(wallet, { [MENU_GROUP_ORDER_PREF_KEY]: [...getMenuGroupOrder()] }).catch(() => { /* the device copy stands */ });
}

/** Groups in the saved order; Favorites and unnamed groups keep their place. */
export function applyMenuGroupOrder<T extends { id: string }>(groups: readonly T[], order: readonly string[]): T[] {
  if (!order.length) return [...groups];
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  const pinned = groups.filter((group) => group.id === "favorites");
  const rest = groups
    .filter((group) => group.id !== "favorites")
    .map((group, i) => ({ group, i }))
    .sort((a, b) => rank(a.group.id) - rank(b.group.id) || a.i - b.i)
    .map(({ group }) => group);
  return [...pinned, ...rest];
}
