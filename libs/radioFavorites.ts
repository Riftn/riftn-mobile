/**
 * Favourite radio stations: the heart on every station and the Favourites row
 * at the top of Radio. Newest first.
 *
 * Saved on the device and in the account's preference blob under
 * `radioFavorites`, the same key and shape as riftn-web lib/radio-favorites:
 * an array of trimmed stations, so the row can draw and play them without
 * asking the directory again.
 */
import { useSyncExternalStore } from "react";
import { storage } from "./storage";
import { saveAccountPrefs } from "./feed-interests";
import type { RadioStation } from "./radio-browser";

export const RADIO_FAVORITES_PREF_KEY = "radioFavorites";
const STORAGE_KEY = "dehub.radioFavorites";
/** The old hero heart kept ids only; folded into favourites once. */
const LEGACY_LIKED_KEY = "dehub.likedStations";
const EMPTY: readonly RadioStation[] = Object.freeze([]);
export const RADIO_FAVORITES_MAX = 50;

const str = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

/** Only what the row and the player need; the rest of a station is dropped. */
export function trimStation(station: RadioStation): RadioStation {
  return {
    stationuuid: str(station.stationuuid, 64),
    name: str(station.name, 120),
    url: str(station.url, 500),
    url_resolved: str(station.url_resolved, 500),
    favicon: str(station.favicon, 500),
    country: "",
    countrycode: str(station.countrycode, 4),
    state: "",
    language: "",
    tags: str(station.tags, 160),
    bitrate: Number(station.bitrate) || 0,
    votes: 0,
    clickcount: 0,
    clicktrend: 0,
    codec: str(station.codec, 16),
  };
}

export function sanitiseRadioFavorites(value: unknown): readonly RadioStation[] {
  if (!Array.isArray(value)) return EMPTY;
  const out: RadioStation[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const station = trimStation(item as RadioStation);
    if (!station.stationuuid || seen.has(station.stationuuid)) continue;
    if (!station.url_resolved && !station.url) continue;
    seen.add(station.stationuuid);
    out.push(station);
    if (out.length >= RADIO_FAVORITES_MAX) break;
  }
  return out.length ? out : EMPTY;
}

let state: readonly RadioStation[] | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function getRadioFavorites(): readonly RadioStation[] {
  if (state) return state;
  try {
    const raw = storage.getString(STORAGE_KEY);
    state = raw ? sanitiseRadioFavorites(JSON.parse(raw)) : EMPTY;
  } catch {
    return EMPTY;
  }
  return state;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useRadioFavorites(): readonly RadioStation[] {
  return useSyncExternalStore(subscribe, getRadioFavorites, () => EMPTY);
}

export function useIsRadioFavorite(stationuuid: string): boolean {
  return useRadioFavorites().some((s) => s.stationuuid === stationuuid);
}

/** Device copy only; `saveRadioFavorites` also pushes to the account. */
export function writeRadioFavorites(list: readonly RadioStation[]): readonly RadioStation[] {
  const clean = sanitiseRadioFavorites(list);
  state = clean;
  try {
    if (clean.length) storage.set(STORAGE_KEY, JSON.stringify(clean));
    else storage.delete(STORAGE_KEY);
  } catch { /* still applies until the app closes */ }
  emit();
  return clean;
}

export function saveRadioFavorites(list: readonly RadioStation[], wallet?: string | null): readonly RadioStation[] {
  const clean = writeRadioFavorites(list);
  if (wallet) saveAccountPrefs(wallet.toLowerCase(), { [RADIO_FAVORITES_PREF_KEY]: [...clean] }).catch(() => { /* the device copy stands */ });
  return clean;
}

/** Add (to the front) or take off one station. Returns true when it is now a favourite. */
export function toggleRadioFavorite(station: RadioStation, wallet?: string | null): boolean {
  const list = getRadioFavorites();
  const has = list.some((s) => s.stationuuid === station.stationuuid);
  saveRadioFavorites(
    has ? list.filter((s) => s.stationuuid !== station.stationuuid) : [trimStation(station), ...list],
    wallet,
  );
  return !has;
}

// A partial lookup or a full store must not discard the only copy of a heart.
function retirePersistedStations(ids: string[]): void {
  const saved = sanitiseRadioFavorites(JSON.parse(storage.getString(STORAGE_KEY) || '[]'));
  const persisted = new Set(saved.map(s => s.stationuuid));
  const latest: unknown = JSON.parse(storage.getString(LEGACY_LIKED_KEY) || '[]');
  if (!Array.isArray(latest)) return;
  const attempted = new Set(ids);
  const pending = latest.filter(id => !attempted.has(id) || !persisted.has(id));
  if (pending.length === latest.length) return;
  if (pending.length) storage.set(LEGACY_LIKED_KEY, JSON.stringify(pending));
  else storage.delete(LEGACY_LIKED_KEY);
}

let migrating = false;

/**
 * Hearts tapped on the old System hero were saved as bare ids. Look them up
 * once and add them, so nobody loses a station they already liked.
 */
export async function migrateLegacyLikedStations(wallet?: string | null): Promise<void> {
  if (migrating) return;

  let ids: string[] = [];
  try {
    const parsed = JSON.parse(storage.getString(LEGACY_LIKED_KEY) || "[]");
    if (Array.isArray(parsed)) ids = parsed.filter((id): id is string => typeof id === "string" && !!id);
  } catch { /* nothing to move */ }
  if (!ids.length) return;
  const have = new Set(getRadioFavorites().map((s) => s.stationuuid));
  const missing = [...new Set(ids.filter(id => !have.has(id)))].slice(0, RADIO_FAVORITES_MAX);
  migrating = true;
  try {
    const { getStationsByUuid } = require("./radio-browser") as typeof import("./radio-browser");
    const found = missing.length && have.size < RADIO_FAVORITES_MAX
      ? (await getStationsByUuid(missing)).filter(station => missing.includes(station?.stationuuid))
      : [];
    if (found.length) saveRadioFavorites([...getRadioFavorites(), ...found.map(trimStation)], wallet);
    retirePersistedStations(ids);
  } catch {
    // Retry on a later visit.
  } finally {
    migrating = false;
  }
}
