import { optionalNativePackage } from "./optionalNative";
import { storage } from "./storage";
import { mirrorDurable, restoreDurable } from "./durable-setting";

type HapticsModule = typeof import("expo-haptics");

// Resolved lazily and optionally: see optionalNative.ts. An older APK without
// ExpoHaptics gets no vibration instead of a crash.
const native = optionalNativePackage(
  "ExpoHaptics",
  () => require("expo-haptics") as HapticsModule,
);

/**
 * Settings > Appearance > "Vibration on taps". On unless turned off, so nobody
 * notices a change until they choose one. Every buzz in the app goes through
 * this file, so the one switch covers the bottom bar and everything else.
 */
const TAP_VIBRATION_KEY = "dehub-tap-vibration";
const listeners = new Set<() => void>();

export function tapVibrationEnabled(): boolean {
  try {
    return storage.getString(TAP_VIBRATION_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setTapVibrationEnabled(enabled: boolean): void {
  try {
    storage.set(TAP_VIBRATION_KEY, enabled ? "on" : "off");
  } catch {
    // Storage unavailable; the choice lasts for this run only.
  }
  mirrorDurable(TAP_VIBRATION_KEY, enabled ? "on" : "off");
  listeners.forEach((listener) => listener());
}

// A choice MMKV lost comes back from its copy on launch (see durable-setting).
export const tapVibrationRestored = restoreDurable(TAP_VIBRATION_KEY, "string", () =>
  listeners.forEach((listener) => listener()),
);

export function subscribeTapVibration(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Tactile feedback for the moments that should feel physical: a reaction, a
 * send, a completed payment. Never awaited and never allowed to throw — a
 * device without a vibrator (or with it turned off) just gets nothing.
 */
const fire = (run: (h: HapticsModule) => Promise<void>) => {
  if (!native || !tapVibrationEnabled()) return;
  try {
    run(native).catch(() => {});
  } catch {}
};

export const haptic = {
  /** Light tick: taps that change state (like, react, send). */
  tap: () => fire((h) => h.impactAsync(h.ImpactFeedbackStyle.Light)),
  /** Firmer bump: long-press trays, primary actions like Post. */
  press: () => fire((h) => h.impactAsync(h.ImpactFeedbackStyle.Medium)),
  /** Crossing a threshold, e.g. swipe-to-reply arming. */
  select: () => fire((h) => h.selectionAsync()),
  success: () => fire((h) => h.notificationAsync(h.NotificationFeedbackType.Success)),
  error: () => fire((h) => h.notificationAsync(h.NotificationFeedbackType.Error)),
};

type ImpactStyle = "light" | "medium" | "heavy" | "soft" | "rigid";
type NotificationType = "success" | "warning" | "error";

const gated = (run: (h: HapticsModule) => Promise<void>): Promise<void> => {
  if (!native || !tapVibrationEnabled()) return Promise.resolve();
  try {
    return run(native);
  } catch (e) {
    return Promise.reject(e);
  }
};

/**
 * The expo-haptics calls, for code written against that API, behind the same
 * switch and the same missing-module guard as `haptic` above.
 */
export const Haptics = {
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy", Soft: "soft", Rigid: "rigid" } as const,
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" } as const,
  impactAsync: (style: ImpactStyle = "medium"): Promise<void> =>
    gated((h) => h.impactAsync(style as unknown as Parameters<HapticsModule["impactAsync"]>[0])),
  notificationAsync: (type: NotificationType = "success"): Promise<void> =>
    gated((h) => h.notificationAsync(type as unknown as Parameters<HapticsModule["notificationAsync"]>[0])),
  selectionAsync: (): Promise<void> => gated((h) => h.selectionAsync()),
};
