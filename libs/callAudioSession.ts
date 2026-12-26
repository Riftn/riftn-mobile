import { AppState, Platform } from "react-native";

/**
 * Keeps the iPhone's audio session with the call while one is running.
 *
 * iOS has one audio session per app and the last writer wins. A feed video
 * that played with sound hands the session back about four seconds after it
 * stops, which lands in the middle of a call that was just started: the
 * session becomes playback only, so the microphone goes quiet, the voice jumps
 * from the ear to the speaker, and the Speaker button has nothing to switch.
 *
 * While a call holds the session the helpers in libs/audioSession leave it
 * alone. expo-video also writes it natively, where nothing here can stop it,
 * so the call puts it back when the sound lands on the wrong side, when
 * Speaker is tapped and when the app comes back to the screen. Never on a
 * timer: every write can be heard as a short gap.
 *
 * Android has no shared category to lose, so it is left alone there.
 */
const BACK_ON_SCREEN_MS = 600;
/** Putting the session back moves the sound itself; its own echo must not start another round. */
const QUIET_AFTER_FIX_MS = 2000;

let holders = 0;

/** True while a call owns the iPhone's audio session. */
export function callHoldsAudio(): boolean {
  return holders > 0;
}

export interface CallAudioHold {
  /**
   * Make the session able to record again, then set the earpiece or speaker.
   * False when there is nothing to do here and the caller sets the route itself.
   */
  restore: () => boolean;
  /** The sound comes out of the ear or the speaker while the person picked the other one. */
  strayed: () => void;
  release: () => void;
}

const NOTHING: CallAudioHold = { restore: () => false, strayed: () => {}, release: () => {} };

/** Hold the session for a call. `applyRoute` tells the call engine which way to play; `speakerOn` is what the person picked. */
export function holdCallAudio(applyRoute: () => void, speakerOn: () => boolean): CallAudioHold {
  if (Platform.OS !== "ios") return NOTHING;
  let released = false;
  let fixedAt = 0;
  let restoreId = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  holders += 1;
  try {
    // Let go of the feed's own hold now, not a few seconds into the call.
    (require("./backgroundVideoAudio") as typeof import("./backgroundVideoAudio")).dropVideoSoundNow();
  } catch {
    // No video module (tests, very old builds).
  }
  const restore = () => {
    if (released) return false;
    const id = ++restoreId;
    fixedAt = Date.now();
    let write: Promise<void>;
    try {
      const { setAudioModeAsync } = require("expo-audio") as typeof import("expo-audio");
      write = setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        allowsBackgroundRecording: true,
        // The session's own default has to match the pick: one that says
        // "earpiece" pulls the voice back to the ear with Speaker on.
        shouldRouteThroughEarpiece: !speakerOn(),
        interruptionMode: "mixWithOthers",
      });
    } catch {
      write = Promise.resolve();
    }
    // A later tap or foreground restore owns the route while its write is pending.
    void write.catch(() => {}).then(() => { if (!released && id === restoreId) applyRoute(); });
    return true;
  };
  const appState = AppState.addEventListener("change", state => {
    if (timer) clearTimeout(timer);
    timer = state === "active" ? setTimeout(restore, BACK_ON_SCREEN_MS) : null;
  });
  return {
    restore,
    strayed: () => { if (Date.now() - fixedAt > QUIET_AFTER_FIX_MS) restore(); },
    release: () => {
      if (released) return;
      released = true;
      holders = Math.max(0, holders - 1);
      if (timer) clearTimeout(timer);
      appState?.remove?.();
      if (holders > 0) return;
      try {
        // The call leaves a recording session behind: hand it back to playback.
        (require("./audioSession") as typeof import("./audioSession")).claimAfterCall();
        (require("./mixWhenSilent") as typeof import("./mixWhenSilent")).mixWhenSilent();
      } catch {
        // No native audio module: nothing to hand back.
      }
    },
  };
}
