import { Platform } from "react-native";

/**
 * Keeps a watched live on the iPhone's media volume.
 *
 * WebRTC sets the audio session up for a call the moment a remote sound
 * starts, so opening a live put the volume buttons on call volume until
 * something else in the app rewrote the session. A viewer sends nothing, so
 * plain playback is put back once the sound has started. Not while this phone
 * is itself on a call or broadcasting: those need the microphone.
 */
const AFTER_START_MS = [500, 1500];

let listening = 0;

/** True while a live is being watched with sound over WebRTC. */
export function liveViewerAudible(): boolean {
  return listening > 0;
}

/** Call when a live starts to sound. Returns the function that lets go. */
export function holdViewerAudio(): () => void {
  if (Platform.OS !== "ios") return () => {};
  listening += 1;
  const write = () => {
    try {
      const { liveAudioHolders } = require("./liveAudioSession") as typeof import("./liveAudioSession");
      if (liveAudioHolders() > 0) return;
      const { configureForBackgroundPlayback } = require("./audioSession") as typeof import("./audioSession");
      // Leaves the session alone during a call.
      void configureForBackgroundPlayback().catch(() => {});
    } catch {
      // No native audio module (tests, very old builds).
    }
  };
  const timers = AFTER_START_MS.map((ms) => setTimeout(write, ms));
  let released = false;
  return () => {
    if (released) return;
    released = true;
    timers.forEach(clearTimeout);
    listening -= 1;
    (require("./mixWhenSilent") as typeof import("./mixWhenSilent")).mixWhenSilent();
  };
}
