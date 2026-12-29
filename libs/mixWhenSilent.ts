import { Platform } from "react-native";

/**
 * Hand the audio session back to mixing once nothing in the app is making
 * sound.
 *
 * A song, the radio, a stage replay, a voice note or a video with sound takes
 * the session (doNotMix, so iOS shows the lock-screen controls). Nothing gave
 * it back when that sound stopped, so the category stayed non-mixing. The next
 * thing that touched the session — a muted feed clip starting, the feed
 * pausing as Search opened, a page or keyboard change pausing a clip — re-
 * activated it and iOS stopped the viewer's own Spotify or Apple Music
 * (Requests board 5548ecb1, 089ebed8, 6610e757).
 *
 * Called whenever the app's audio focus is released, a stage replay pauses or
 * the app comes back to the foreground. It waits a moment (a song handing over
 * to the next one, or a swipe between shorts, must not flip the session off
 * and on) and only acts when the last write here took the session and nothing
 * now plays with sound, records, broadcasts or is on a call.
 */
const SETTLE_MS = 1200;
let timer: ReturnType<typeof setTimeout> | null = null;

/** True while anything in the app plays sound, records, broadcasts or is on a call. */
export function somethingAudible(): boolean {
  try {
    const { hasAudioFocus } = require("./audioFocus") as typeof import("./audioFocus");
    if (hasAudioFocus()) return true;
  } catch {}
  try {
    const { videoSoundPlaying } = require("./backgroundVideoAudio") as typeof import("./backgroundVideoAudio");
    if (videoSoundPlaying()) return true;
  } catch {}
  try {
    const { liveAudioHolders } = require("./liveAudioSession") as typeof import("./liveAudioSession");
    if (liveAudioHolders() > 0) return true;
  } catch {}
  try {
    const { liveViewerAudible } = require("./liveViewerAudio") as typeof import("./liveViewerAudio");
    if (liveViewerAudible()) return true;
  } catch {}
  try {
    const { visualActivity } = require("./visualActivity") as typeof import("./visualActivity");
    if (visualActivity.isCallBusy() || visualActivity.isPublishingLive()) return true;
  } catch {}
  try {
    const { getStageRecordingPlayer } = require("./stage-playback") as typeof import("./stage-playback");
    if (getStageRecordingPlayer()?.playing) return true;
  } catch {}
  return false;
}

/** Run the check now. Exported for tests. */
export function settleMixing(): void {
  timer = null;
  try {
    const session = require("./audioSession") as typeof import("./audioSession");
    if (!session.sessionClaimed() || session.sessionRecording()) return;
    if (somethingAudible()) return;
    void session.releaseBackgroundPlayback().catch(() => {});
  } catch {
    // No native audio module (tests, very old builds): nothing to hand back.
  }
}

/** Ask for the session to go back to mixing once the app is silent. */
export function mixWhenSilent(): void {
  if (Platform.OS !== "ios") return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(settleMixing, SETTLE_MS);
}
