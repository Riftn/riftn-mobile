import { AppState, Platform } from "react-native";
import { releaseBackgroundPlayback } from "./audioSession";
import { mixWhenSilent } from "./mixWhenSilent";

/**
 * Open the app without stopping the viewer's music.
 *
 * An iOS app starts in the `soloAmbient` audio category, which silences
 * other apps the moment anything activates the session. The first muted feed
 * video can start before expo-video has switched the session to mixing, so
 * opening the app stopped Spotify or Apple Music even though nothing here
 * made a sound (Requests board f0089f5a).
 *
 * Setting the mixing category before any player exists closes that gap. It
 * only sets the category and does not activate the session; anything that
 * plays with sound still takes the session through
 * configureForBackgroundPlayback() or expo-video's own mixing rules.
 */
let done = false;

/**
 * React Native creates react-native-agora's native module as the app opens,
 * before any call or stage, and in the installed builds that module sets up
 * picture in picture straight away: it switches the session to non-mixing
 * playback and activates it, about a second after the line above has run.
 * That stopped the viewer's music on every open, and the session stayed
 * non-mixing, so the next clip or keyboard pause stopped it again (Requests
 * board df1f68f6; seen in the simulator's [AudioTrace] log). The store build
 * after 1.20.4 no longer does it (patches/react-native-agora+4.5.4.patch).
 * Until then the category is handed back to mixing once that setup has run,
 * so it is only the open itself that can stop the music, not the next clip
 * or keyboard. The session is not deactivated here: that would also stop a
 * muted clip already playing on Home.
 */
const AFTER_NATIVE_SETUP_MS = [1500, 4000];

function handBackAfterNativeSetup(): void {
  try {
    const { somethingAudible } = require("./mixWhenSilent") as typeof import("./mixWhenSilent");
    if (somethingAudible()) return;
    const { sessionClaimed, sessionRecording } = require("./audioSession") as typeof import("./audioSession");
    if (sessionClaimed() || sessionRecording()) return;
  } catch {
    return;
  }
  void releaseBackgroundPlayback().catch(() => {});
}

export function mixWithOtherAppsOnLaunch(): void {
  if (done || Platform.OS !== "ios") return;
  done = true;
  void releaseBackgroundPlayback().catch(() => {});
  for (const ms of AFTER_NATIVE_SETUP_MS) setTimeout(handBackAfterNativeSetup, ms);
  // Coming back to the app is an "open" too: a session something took before
  // the app was left must not stop the music the viewer started meanwhile.
  try {
    AppState?.addEventListener?.("change", (state) => {
      if (state === "active") mixWhenSilent();
    });
  } catch {
    // No AppState (tests that mock react-native partly).
  }
}

mixWithOtherAppsOnLaunch();
