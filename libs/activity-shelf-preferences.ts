import { useSyncExternalStore } from "react";
import { storage } from "./storage";

const KEY = "activity-shelf-preferences";
/** How the row draws: full pills until it gets busy (auto), or always one look. */
export type ActivityView = "auto" | "full" | "faces";
/** All of it is kept on this device only. */
type Preferences = { hidden: boolean; statusesHidden: boolean; view: ActivityView; /** Faces only without their word tags. */ tagsHidden: boolean; dismissed: string[] };

function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(storage.getString(KEY) ?? "{}");
    return {
      hidden: saved?.hidden === true,
      statusesHidden: saved?.statusesHidden === true,
      // `expanded` is how earlier versions saved the full pills choice.
      view: saved?.view === "full" || saved?.view === "faces" ? saved.view : saved?.expanded === true ? "full" : "auto",
      tagsHidden: saved?.tagsHidden === true,
      dismissed: Array.isArray(saved?.dismissed) ? saved.dismissed.filter((id: unknown) => typeof id === "string") : [],
    };
  } catch {
    return { hidden: false, statusesHidden: false, view: "auto", tagsHidden: false, dismissed: [] };
  }
}

let preferences = readPreferences();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getActivityShelfPreferences = () => preferences;

export function useActivityShelfPreferences() {
  return useSyncExternalStore(subscribe, getActivityShelfPreferences);
}

function save(next: Preferences) {
  preferences = next;
  try { storage.set(KEY, JSON.stringify(next)); } catch { /* Keep the session preference. */ }
  listeners.forEach(listener => listener());
}

export function setActivityBarHidden(hidden: boolean, bar: "activity" | "status" = "activity") {
  save({ ...preferences, [bar === "status" ? "statusesHidden" : "hidden"]: hidden });
}

export function setActivityItemsHidden(ids: string[], hidden: boolean) {
  const dismissed = preferences.dismissed.filter(id => !ids.includes(id));
  if (hidden) dismissed.push(...ids);
  save({ ...preferences, dismissed: dismissed.slice(-256) });
}

export function setActivityView(view: ActivityView) {
  save({ ...preferences, view });
}

export function setActivityTagsHidden(tagsHidden: boolean) {
  save({ ...preferences, tagsHidden });
}
