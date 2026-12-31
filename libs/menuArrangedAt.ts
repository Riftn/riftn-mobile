import AsyncStorage from "@react-native-async-storage/async-storage";

export const MENU_ARRANGED_AT_PREF_KEY = "menuArrangedAt";
const MENU_KEYS = [
  "menuOrder", "barOrder", "homeShortcuts", "menuGroupMoves",
  "menuGroupOrder", "menuFavorites", "menuLayout",
];

type Preferences = Record<string, unknown>;
type MenuCopy = { saved: Preferences; pending: Preferences };
const copies = new Map<string, MenuCopy>();

function storageKey(wallet: string) {
  return "dehub.profileMenu." + wallet.toLowerCase();
}

function menuOnly(prefs: Preferences) {
  return Object.fromEntries(MENU_KEYS.filter(key => key in prefs).map(key => [key, prefs[key]]));
}

function persist(wallet: string, copy: MenuCopy) {
  copies.set(storageKey(wallet), copy);
  AsyncStorage.setItem(storageKey(wallet), JSON.stringify(copy)).catch(() => {});
}

export async function readProfileMenu(wallet: string): Promise<MenuCopy> {
  const key = storageKey(wallet);
  const existing = copies.get(key);
  if (existing) return existing;
  let copy: MenuCopy = { saved: {}, pending: {} };
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      copy = { saved: menuOnly(parsed.saved), pending: menuOnly(parsed.pending) };
    }
  } catch { /* Fall back to the account's server preferences. */ }
  const current = copies.get(key) ?? copy;
  copies.set(key, current);
  return current;
}

// Remember only this profile's unacknowledged edits, including explicit resets.
export async function stageMenuEdits(wallet: string, patch: Preferences) {
  const edits = menuOnly(patch);
  if (!Object.keys(edits).length) return patch;
  await readProfileMenu(wallet);
  const current = copies.get(storageKey(wallet))!;
  const pending = { ...current.pending, ...edits };
  persist(wallet, { saved: current.saved, pending });
  return { ...patch, ...pending, [MENU_ARRANGED_AT_PREF_KEY]: Date.now() };
}

export function receiveProfileMenu(wallet: string, server: Preferences, written?: Preferences) {
  const pending = { ...copies.get(storageKey(wallet))?.pending };
  if (written) {
    for (const key of Object.keys(pending)) {
      if (pending[key] === written[key]) delete pending[key];
    }
  }
  const saved = menuOnly(server);
  persist(wallet, { saved, pending });
  return { ...saved, ...pending };
}
