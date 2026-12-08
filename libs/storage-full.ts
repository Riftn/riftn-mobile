import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { storage } from "./storage";

/** Recognise a full Android cache so disposable entries can be cleared. */
export function isStorageFullError(error: unknown): boolean {
  const message =
    typeof error === "string"
      ? error
      : typeof (error as { message?: unknown })?.message === "string"
        ? (error as { message: string }).message
        : "";
  return /SQLITE_FULL|disk is full|database or disk|ENOSPC|no space left|quota/i.test(message);
}

// Keys that only hold re-downloadable or re-buildable data. Never the session,
// wallets, drafts or settings.
const DISPOSABLE_PREFIXES = [
  "locale-pack:",
  "msg-cache-v1:",
  "dm-cache-v2:",
  "error_reporter_",
];

let freeing: Promise<number> | null = null;

/** Remove disposable caches from AsyncStorage. Returns how many keys went. */
export function freeAsyncStorageSpace(): Promise<number> {
  if (freeing) return freeing;
  freeing = (async () => {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const drop = keys.filter((k) => DISPOSABLE_PREFIXES.some((p) => k.startsWith(p)));
      if (drop.length) await AsyncStorage.multiRemove(drop);
      return drop.length;
    } catch {
      return 0;
    }
  })().finally(() => {
    freeing = null;
  });
  return freeing;
}

const FALLBACK_PREFIX = "asfallback:";

// Index only the key names. A signed-out marker in SecureStore prevents
// interrupted cleanup from resurrecting a legacy session after restart.
const SECURE_PREFIX = "identity.";
const INDEX_PREFIX = "identity-index:";
let pending: Promise<void> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation);
  pending = result.then(() => undefined, () => undefined);
  return result;
}

async function saveSession(key: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(SECURE_PREFIX + key, value);
  storage.set(INDEX_PREFIX + key, "1");
  storage.delete(FALLBACK_PREFIX + key);
  await AsyncStorage.removeItem(key);
}

async function readSession(key: string): Promise<string | null> {
  // Keychain values may outlive an iOS installation. Only use a session
  // published by this installation, even if its key name is predictable.
  if (storage.getString(INDEX_PREFIX + key)) {
    const secure = await SecureStore.getItemAsync(SECURE_PREFIX + key);
    return secure || null;
  }
  const legacy = storage.getString(FALLBACK_PREFIX + key) ?? await AsyncStorage.getItem(key);
  if (legacy != null) await saveSession(key, legacy);
  return legacy;
}

export const resilientAsyncStorage = {
  getItem(key: string) {
    return serialized(() => readSession(key));
  },
  setItem(key: string, value: string) {
    return serialized(() => saveSession(key, value));
  },
  removeItem(key: string) {
    return serialized(() => saveSession(key, ""));
  },
};

export async function sessionKeys(): Promise<string[]> {
  const keys = new Set<string>(await AsyncStorage.getAllKeys());
  for (const name of storage.getAllKeys()) {
    for (const prefix of [INDEX_PREFIX, FALLBACK_PREFIX]) {
      if (name.startsWith(prefix)) keys.add(name.slice(prefix.length));
    }
  }
  return [...keys].filter(key => /^sb-.+-auth-token$/.test(key));
}

export function clearIdentitySessions(preserveUid?: string): Promise<void> {
  return serialized(async () => {
    for (const key of await sessionKeys()) {
      if (preserveUid) {
        const raw = await readSession(key);
        try {
          if (raw && JSON.parse(raw)?.user?.id === preserveUid) continue;
        } catch {
          // An unreadable record cannot prove ownership.
        }
      }
      await saveSession(key, "");
    }
  });
}

/**
 * Everything the app can safely throw away to make room: the disposable
 * AsyncStorage caches, the saved feed and the image disk cache. Never the
 * session, wallets, drafts or settings.
 */
export async function clearAppCaches(): Promise<void> {
  await freeAsyncStorageSpace();
  try {
    require("./queryCacheStore").dropSavedQueryCache();
  } catch {
    // feed cache already gone
  }
  try {
    const { Image } = await import("expo-image");
    await Image.clearDiskCache();
  } catch {
    // image cache unavailable
  }
}
