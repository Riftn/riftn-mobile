import { AppState, Platform } from "react-native";
import { setAudioModeAsync } from "expo-audio";

/**
 * Keeps the iPhone's audio session able to record while a live broadcast is
 * publishing its microphone over WebRTC.
 *
 * iOS has one audio session per app and the last writer wins. expo-video
 * rewrites it to "playback only" every time any player in the app plays,
 * pauses, mutes or goes to the background (VideoManager.setAudioSession), and
 * so do the playback helpers in libs/audioSession. A playback-only session
 * cannot record, so WebRTC's microphone stops delivering: viewers see the
 * picture with no sound. Worse, once the creator leaves the app (which a
 * screen share does on purpose) an app that is neither recording nor playing
 * is suspended by iOS, so the screen frames stop reaching the encoder and the
 * broadcast dies for every viewer.
 *
 * Nothing here can stop those writers, so while a broadcast holds the session
 * it puts the record category back: straight away, shortly after every app
 * state change (when expo-video pauses its players), and whenever the
 * microphone is seen to have stopped. WebRTC restarts its audio unit by itself
 * once recording is allowed again.
 *
 * It must NOT be put back on a blind timer. The WebRTC sound clock only counts
 * samples it was given, so every slice of sound lost moves the voice ahead of
 * the picture for the rest of the broadcast. Two iPhone broadcasts made while
 * this ran every 2 s lost 0.5% of their sound and ended seconds out of step.
 *
 * Mixes with other apps, so a game or video being shared keeps its own sound.
 * Android has no shared category to lose, so it is left alone there.
 */
const CHECK_MS = 1000;
const AFTER_APP_STATE_MS = [150, 600, 1500, 3000];

/**
 * A number that grows while the microphone delivers sound, or null when that
 * cannot be told yet (nothing is being sent).
 */
export type MicProgress = () => Promise<number | null>;

let holders = 0;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;
let pending: ReturnType<typeof setTimeout>[] = [];

function assertRecording(): void {
  setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    allowsBackgroundRecording: true,
    interruptionMode: "mixWithOthers",
  }).catch(() => {});
}

/** Puts recording back only when the microphone has not moved since the last look. */
function watchMic(progress?: MicProgress): () => Promise<void> {
  let last: number | null = null;
  let looking = false;
  return async () => {
    if (looking) return;
    looking = true;
    const now = progress ? await progress().catch(() => null) : null;
    looking = false;
    if (holders === 0) return;
    const moved = now !== null && (last === null || now !== last);
    last = now;
    if (!moved) assertRecording();
  };
}

function clearPending(): void {
  pending.forEach(clearTimeout);
  pending = [];
}

/**
 * Start holding the session for a broadcast. Returns the release function;
 * holds nest, and the session goes back to plain playback when the last one
 * is released.
 */
export function holdLiveAudioSession(progress?: MicProgress): () => void {
  if (Platform.OS !== "ios") return () => {};
  holders += 1;
  if (holders === 1) {
    assertRecording();
    heartbeat = setInterval(watchMic(progress), CHECK_MS);
    appStateSub = AppState.addEventListener("change", () => {
      clearPending();
      pending = AFTER_APP_STATE_MS.map((ms) => setTimeout(assertRecording, ms));
    });
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders = Math.max(0, holders - 1);
    if (holders > 0) return;
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
    appStateSub?.remove();
    appStateSub = null;
    clearPending();
    setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      allowsBackgroundRecording: false,
      interruptionMode: "mixWithOthers",
    }).catch(() => {});
  };
}

/** For tests. */
export function liveAudioHolders(): number {
  return holders;
}
