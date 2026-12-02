/**
 * When the menu was last arranged on this phone.
 *
 * Menu order, bar order, Home shortcuts, tile group moves, group order and
 * menu favourites are saved per account. Someone with two profiles on one
 * phone drags Build to the top on one, switches, and the other profile's
 * older layout came back; switching back after an app update could do the
 * same. The phone now remembers when it was last arranged, and the account
 * blob carries the same stamp (`menuArrangedAt`). On sign-in the newer side
 * wins: a fresher drag on this phone is kept and pushed to the account,
 * otherwise the account's layout (set on the web or another phone) applies.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export const MENU_ARRANGED_AT_PREF_KEY = "menuArrangedAt";
const STORAGE_KEY = "dehub.menuArrangedAt";

/** Account pref keys that make up the menu's arrangement. */
export const MENU_ARRANGEMENT_PREF_KEYS = [
  "menuOrder",
  "barOrder",
  "homeShortcuts",
  "menuGroupMoves",
  "menuGroupOrder",
  "menuFavorites",
] as const;

let cached: number | null = null;

export function sanitiseArrangedAt(value: unknown): number {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export async function getDeviceMenuArrangedAt(): Promise<number> {
  if (cached !== null) return cached;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    // A stamp written while this read was in flight wins.
    if (cached === null) cached = sanitiseArrangedAt(raw);
  } catch {
    if (cached === null) cached = 0;
  }
  return cached ?? 0;
}

export function setDeviceMenuArrangedAt(at: number) {
  const clean = sanitiseArrangedAt(at);
  cached = clean;
  (clean
    ? AsyncStorage.setItem(STORAGE_KEY, String(clean))
    : AsyncStorage.removeItem(STORAGE_KEY)
  ).catch(() => { /* best effort */ });
}

export function touchesMenuArrangement(patch: Record<string, unknown>): boolean {
  return MENU_ARRANGEMENT_PREF_KEYS.some((key) => key in patch);
}

/**
 * Adds the arranged-at stamp to a prefs write that changes the arrangement,
 * and records the same time on this phone. A write that already carries a
 * stamp (sign-in adopting this phone's layout) keeps it.
 */
export function stampMenuArrangement(patch: Record<string, unknown>): Record<string, unknown> {
  if (!touchesMenuArrangement(patch) || MENU_ARRANGED_AT_PREF_KEY in patch) return patch;
  const at = Date.now();
  setDeviceMenuArrangedAt(at);
  return { ...patch, [MENU_ARRANGED_AT_PREF_KEY]: at };
}

/** Test hook. */
export function __resetMenuArrangedAtForTests() {
  cached = null;
}
