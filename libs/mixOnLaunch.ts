import { Platform } from "react-native";
import { releaseBackgroundPlayback } from "./audioSession";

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

export function mixWithOtherAppsOnLaunch(): void {
  if (done || Platform.OS !== "ios") return;
  done = true;
  void releaseBackgroundPlayback().catch(() => {});
}

mixWithOtherAppsOnLaunch();
