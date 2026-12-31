/**
 * Nav order: the order a person dragged their menus into.
 *
 *   - `menu` the menu drawer's tile grid (web: the phone menu sheet)
 *   - `bar`  the bottom nav bar (web: the phone bottom nav pill)
 *
 * Each is a list of ids. An id is the destination's i18n key, mapped to the
 * key web uses where the two differ (SHARED_IDS), so an order set on the
 * phone's browser and one set in the app are the same list. Saved on the
 * device first, then to the account's preference blob (`menuOrder`,
 * `barOrder`) when signed in, which is what dehubweb lib/nav-order reads.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { saveAccountPrefs } from "./feed-interests";

export type NavOrderSurface = "menu" | "bar" | "home";

export const NAV_ORDER_PREF_KEYS: Record<NavOrderSurface, string> = {
  menu: "menuOrder",
  bar: "barOrder",
  home: "homeShortcuts",
};

const STORAGE_PREFIX = "dehub.navOrder.";
const EMPTY: string[] = [];
const MAX_IDS = 200;

/** App label keys whose web twin is keyed differently. */
const SHARED_IDS: Record<string, string> = {
  "nav.stages": "stages.title",
  "screens.work": "work.title",
  "screens.stores": "stores.title",
  "screens.usernames": "usernames.title",
  "screens.accounts": "accounts.title",
  "nav.ads": "nav.advertising",
  "nav.tv": "nav.liveTv",
  "nav.market": "fractions.title", // The Fractions row, called Market since 2026-12-08: same saved spot.
  "nav.nfts": "nftMarket.title",
  "converter.import": "nav.converter", // Import, once Converter.
  "nav.superpowers": "superpowers.title",
  "comparison.title": "Compare Riftn", // Keep existing drawer, bar and shortcut positions.
};

export const navOrderId = (labelKey: string) => SHARED_IDS[labelKey] ?? labelKey;

/**
 * Menu rows that were folded into another page. A saved order, pin or
 * favourite that still names one points at the page that took it over.
 * Same list in riftn-web lib/nav-order (with web's own ids).
 */
export const RETIRED_NAV_IDS: Readonly<Record<string, string>> = {
  // Activity became the market page's Activity tab.
  "nav.activity": navOrderId("nav.nfts"),
  // The separate Market row (once Fractions) folded into NFTs & Fractions,
  // which opens the same screen.
  "nav.market": navOrderId("nav.nfts"),
  [navOrderId("nav.market")]: navOrderId("nav.nfts"),
  // Migrate all is the Full migration tab of the same page.
  "migrate.title": "nav.converter",
};

/** The id to keep for a saved id: its new home if the row was retired. */
export const liveNavId = (id: string): string =>
  Object.prototype.hasOwnProperty.call(RETIRED_NAV_IDS, id) ? RETIRED_NAV_IDS[id] : id;

export function sanitiseNavOrder(value: unknown): string[] {
  if (!Array.isArray(value)) return EMPTY;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    const id = typeof raw === "string" ? liveNavId(raw) : raw;
    if (typeof id !== "string" || !id || id.length > 80 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_IDS) break;
  }
  return out;
}

const state: Record<NavOrderSurface, string[]> = { menu: EMPTY, bar: EMPTY, home: EMPTY };
const listeners = new Set<() => void>();
let loaded = false;
const touched = new Set<NavOrderSurface>();

function emit() {
  listeners.forEach((fn) => fn());
}

function load() {
  if (loaded) return;
  loaded = true;
  (["menu", "bar", "home"] as NavOrderSurface[]).forEach((surface) => {
    AsyncStorage.getItem(STORAGE_PREFIX + surface)
      .then((raw) => {
        if (!raw) return;
        const ids = sanitiseNavOrder(JSON.parse(raw));
        // A write that landed while this read was in flight wins.
        if (!touched.has(surface) && ids.length) {
          state[surface] = ids;
          emit();
        }
      })
      .catch(() => { /* keep the default order */ });
  });
}

function subscribe(fn: () => void) {
  load();
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getNavOrder(surface: NavOrderSurface): string[] {
  load();
  return state[surface];
}

export function useNavOrder(surface: NavOrderSurface): string[] {
  return useSyncExternalStore(subscribe, () => getNavOrder(surface), () => EMPTY);
}

/** Device copy only. `saveNavOrder` also pushes to the account. */
export function writeNavOrder(surface: NavOrderSurface, ids: string[]) {
  touched.add(surface);
  const clean = sanitiseNavOrder(ids);
  // Signing in and syncing write the same menu again: no redraw for that.
  if (JSON.stringify(clean) !== JSON.stringify(state[surface])) {
    state[surface] = clean.length ? clean : EMPTY;
    emit();
  }
  (clean.length
    ? AsyncStorage.setItem(STORAGE_PREFIX + surface, JSON.stringify(clean))
    : AsyncStorage.removeItem(STORAGE_PREFIX + surface)
  ).catch(() => { /* best effort */ });
}

/**
 * Save a drag. `visible` is the new on-screen order; ids not on screen
 * (filtered out here, or only on web) keep their place via mergeNavOrder.
 */
export function saveNavOrder(surface: NavOrderSurface, visible: string[], defaultIds: string[], wallet?: string | null) {
  const saved = getNavOrder(surface);
  const next = mergeNavOrder(saved.length ? saved : defaultIds, visible);
  writeNavOrder(surface, next);
  if (wallet) {
    saveAccountPrefs(wallet, { [NAV_ORDER_PREF_KEYS[surface]]: next }).catch(() => { /* the device copy stands */ });
  }
}

export function toggleHomeShortcut(id: string, wallet?: string | null) {
  id = liveNavId(id);
  const previous = getNavOrder("home");
  const next = previous.includes(id) ? previous.filter(pin => pin !== id) : [...previous, id];
  writeNavOrder("home", next);
  if (wallet) saveAccountPrefs(wallet, { [NAV_ORDER_PREF_KEYS.home]: next }).catch(() => {});
}

export function resetNavOrder(surface: NavOrderSurface, wallet?: string | null) {
  writeNavOrder(surface, []);
  if (wallet) {
    saveAccountPrefs(wallet, { [NAV_ORDER_PREF_KEYS[surface]]: [] }).catch(() => { /* best effort */ });
  }
}

/**
 * Put `items` in the saved order. Anything the saved order doesn't know keeps
 * its default spot, straight after the item it follows by default.
 */
export function applyNavOrder<T>(items: T[], order: string[], idOf: (item: T) => string): T[] {
  if (!order.length) return items;
  const byId = new Map<string, T>();
  items.forEach((item) => byId.set(liveNavId(idOf(item)), item));
  const placed: T[] = [];
  const used = new Set<string>();
  for (const id of sanitiseNavOrder(order)) {
    const item = byId.get(id);
    if (item !== undefined && !used.has(id)) {
      placed.push(item);
      used.add(id);
    }
  }
  if (used.size === items.length) return placed;
  items.forEach((item, index) => {
    const id = liveNavId(idOf(item));
    if (used.has(id)) return;
    let at = 0;
    for (let i = index - 1; i >= 0; i -= 1) {
      const prev = placed.indexOf(items[i]);
      if (prev >= 0) {
        at = prev + 1;
        break;
      }
    }
    placed.splice(at, 0, item);
    used.add(id);
  });
  return placed;
}

/** The full list to save after a drag; hidden ids keep their place. */
export function mergeNavOrder(previous: string[], visible: string[]): string[] {
  previous = sanitiseNavOrder(previous);
  const result = [...sanitiseNavOrder(visible)];
  const inResult = new Set(result);
  previous.forEach((id, index) => {
    if (inResult.has(id)) return;
    let at = 0;
    for (let i = index - 1; i >= 0; i -= 1) {
      const prev = result.indexOf(previous[i]);
      if (prev >= 0) {
        at = prev + 1;
        break;
      }
    }
    result.splice(at, 0, id);
    inResult.add(id);
  });
  return result;
}

