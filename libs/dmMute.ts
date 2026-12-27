import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";

const KEY = "dehub_dm_dnd";
const listeners = new Set<() => void>();
let state = { muted: false, ready: false, saving: false };
let loading: Promise<boolean> | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(next: typeof state) {
  state = next;
  listeners.forEach(listener => listener());
}

// The inbox, Settings and the foreground notification handler share one read.
// Do not accept writes until hydration finishes or announce an unsaved change.
export async function readDmMute(): Promise<boolean> {
  if (state.ready) return state.muted;
  loading ??= AsyncStorage.getItem(KEY).then(value => {
    publish({ muted: value === "true", ready: true, saving: false });
    return state.muted;
  }).catch(() => false).finally(() => { loading = undefined; });
  return loading;
}

export async function setDmMute(muted: boolean) {
  if (!state.ready || state.saving || state.muted === muted) return;
  publish({ ...state, saving: true });
  try {
    await AsyncStorage.setItem(KEY, String(muted));
    publish({ muted, ready: true, saving: false });
  } catch {
    publish({ ...state, saving: false });
  }
}

export function useDmMute() {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  useEffect(() => { void readDmMute(); }, []);
  return { muted: snapshot.muted, disabled: !snapshot.ready || snapshot.saving, setMuted: setDmMute };
}
