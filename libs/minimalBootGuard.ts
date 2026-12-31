import { storage } from "./storage";

/**
 * Keeps a bad themed launch from becoming a bad every-launch.
 *
 * The theme is saved, so anything that stops the app coming up in a theme
 * repeats on every launch, and the only way back to System is a Settings
 * screen the user cannot reach. Each launch that starts in a theme leaves a
 * note here; the preloader lifting clears it (libs/bootReveal.ts).
 *
 * One launch that never showed the app is not enough to give up on the
 * theme: closing the app from the app switcher while it was still starting,
 * or iPhone starting it in the background for a notification and suspending
 * it, both left the note standing, and the next launch quietly saved System
 * over the person's pick ("I chose Winter Drops and it went back to
 * default"). So the fallback waits for two such launches in a row, and a
 * launch in the background leaves no note at all.
 */
const PENDING_KEY = "minimal-boot-pending-v2";
const OLD_PENDING_KEY = "minimal-boot-pending-v1";
/** Launches in a row that never showed the app before the theme is dropped. */
const STRIKES = 2;

function inBackground(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("react-native").AppState?.currentState === "background";
  } catch {
    return false;
  }
}

/** True when this launch may start in its theme; false after launches that never came up. */
export function claimMinimalLaunch(appVisible = false): boolean {
  // Preferences may resolve after the boot cover has already lifted.
  if (appVisible) {
    settleMinimalLaunch();
    return true;
  }
  if (inBackground()) return true;
  try {
    storage.delete(OLD_PENDING_KEY);
    const missed = storage.getNumber(PENDING_KEY) ?? 0;
    if (missed >= STRIKES) {
      storage.delete(PENDING_KEY);
      return false;
    }
    storage.set(PENDING_KEY, missed + 1);
  } catch {
    /* MMKV unavailable: no guard, but never block the theme on it */
  }
  return true;
}

/** The app is on screen: this launch came up fine. */
export function settleMinimalLaunch(): void {
  try {
    storage.delete(PENDING_KEY);
    storage.delete(OLD_PENDING_KEY);
  } catch {
    /* nothing to clear */
  }
}
