/**
 * "Update available" — is a newer store build out than the one installed?
 * ========================================================================
 * OTA updates keep the JavaScript current, but a native change only arrives
 * with a store build, so people on an old binary need telling. This asks the
 * public listing for the latest version and compares it with the installed
 * binary's own version:
 *
 *  - iOS: the App Store lookup for the bundle id.
 *  - Android: the latest public release on Riftn's own git host, which is
 *    published with each Android store build.
 *
 * Checked at most every few hours, quietly: a failed lookup shows nothing.
 * Closing the notice hides it until a newer version than the dismissed one;
 * snoozing hides it until the app is next opened.
 */
import { useEffect, useState } from "react";
import { Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import { APP_STORE_LINK, GOOGLE_PLAY_LINK } from "../config/links";

const IOS_LOOKUP_URL = "https://itunes.apple.com/lookup?bundleId=io.dehub.mobile";
const ANDROID_RELEASE_URL = "https://git.riftn.com/api/v1/repos/RiftnApps/mobile/releases/latest";
const IOS_STORE_DEEP_URL = "itms-apps://apps.apple.com/app/id6770382811";
const ANDROID_STORE_DEEP_URL = "market://details?id=io.dehub.mobile";
const DISMISSED_KEY = "riftn-store-update-dismissed";
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const LOOKUP_TIMEOUT_MS = 8000;

/** "v1.21.0" or "1.21" as a plain dotted version, or null when it is not one. */
export function parseVersion(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = /^v?(\d+(?:\.\d+){0,3})$/i.exec(raw.trim());
  return match ? match[1] : null;
}

/** Negative when a is older than b, positive when newer, 0 when the same. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function lookupLatest(): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  try {
    if (Platform.OS === "ios") {
      const res = await fetch(`${IOS_LOOKUP_URL}&t=${Date.now()}`, { signal: controller.signal });
      if (!res.ok) return null;
      const body = (await res.json()) as { results?: Array<{ version?: unknown }> };
      return parseVersion(body.results?.[0]?.version);
    }
    if (Platform.OS === "android") {
      const res = await fetch(ANDROID_RELEASE_URL, { signal: controller.signal, headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      const body = (await res.json()) as { tag_name?: unknown; draft?: unknown; prerelease?: unknown };
      if (body.draft === true || body.prerelease === true) return null;
      return parseVersion(body.tag_name);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

type State = { latest: string | null; dismissed: string | null; snoozed: string | null };

let state: State = { latest: null, dismissed: null, snoozed: null };
let checkedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function refresh(now = Date.now()): Promise<void> {
  if (inflight) return inflight;
  if (now - checkedAt < CHECK_EVERY_MS) return Promise.resolve();
  checkedAt = now;
  inflight = (async () => {
    const [latest, dismissed] = await Promise.all([
      lookupLatest(),
      AsyncStorage.getItem(DISMISSED_KEY).catch(() => null),
    ]);
    publish({ latest: latest ?? state.latest, dismissed: parseVersion(dismissed) });
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/** The newer store version to offer, or null when there is nothing to say. */
function offered({ latest, dismissed, snoozed }: State): string | null {
  const installed = parseVersion(Application.nativeApplicationVersion);
  if (!latest || !installed) return null;
  if (compareVersions(latest, installed) <= 0) return null;
  if (dismissed && compareVersions(latest, dismissed) <= 0) return null;
  if (latest === snoozed) return null;
  return latest;
}

export function snoozeStoreUpdate(): void {
  publish({ snoozed: state.latest });
}

export function dismissStoreUpdate(): void {
  const version = state.latest;
  if (!version) return;
  publish({ dismissed: version });
  void AsyncStorage.setItem(DISMISSED_KEY, version).catch(() => undefined);
}

export async function openStoreListing(): Promise<void> {
  const deep = Platform.OS === "ios" ? IOS_STORE_DEEP_URL : ANDROID_STORE_DEEP_URL;
  const web = Platform.OS === "ios" ? APP_STORE_LINK : GOOGLE_PLAY_LINK;
  try {
    await Linking.openURL(deep);
  } catch {
    await Linking.openURL(web).catch(() => undefined);
  }
}

/**
 * The version to offer, if any. `check` starts a (throttled) lookup; without it
 * the hook only follows what the toast's own check found.
 */
export function useStoreUpdate(check = true): string | null {
  const [version, setVersion] = useState<string | null>(() => offered(state));
  useEffect(() => {
    const listener = () => setVersion(offered(state));
    listeners.add(listener);
    listener();
    if (check && (Platform.OS === "ios" || Platform.OS === "android")) void refresh();
    return () => {
      listeners.delete(listener);
    };
  }, [check]);
  return version;
}
