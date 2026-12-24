import { setAudioModeAsync } from "expo-audio";
import { callHoldsAudio } from "./callAudioSession";

/**
 * Single place that configures the audio session, replacing the 14 scattered
 * `Audio.setAudioModeAsync` calls that used to live in expo-av consumers.
 *
 * Why it is centralised: during the expo-av -> expo-audio migration both native
 * modules can be loaded at once, and each one owns the iOS AVAudioSession
 * category. If a half-migrated app has some screens calling expo-av's
 * setAudioModeAsync and others calling expo-audio's, they overwrite each
 * other's category and playback silently stops working with the ringer off.
 * Routing every caller through here means the last writer is always
 * expo-audio.
 *
 * PLATFORM NOTE: on Android, expo-audio forwards only
 * `shouldPlayInBackground`, `shouldRouteThroughEarpiece`, `interruptionMode`
 * and `allowsBackgroundRecording` to native. `playsInSilentMode` and
 * `allowsRecording` are iOS-only — which is parity with the expo-av fields
 * they replace (`playsInSilentModeIOS`, `allowsRecordingIOS`), not a
 * regression.
 *
 * `interruptionMode` takes a plain string. expo-audio has no
 * `InterruptionModeIOS` / `InterruptionModeAndroid` runtime enums — those are
 * a type-only union now, so importing them in a value position fails at
 * bundle time rather than typecheck time.
 */

/**
 * What the last helper here did to the session, so libs/mixWhenSilent can
 * hand it back to mixing once nothing in the app is making sound.
 *
 * iOS keeps the category until someone changes it. A song, a voice note or a
 * fullscreen video that took the session (doNotMix or duckOthers) and then
 * stopped left it that way, so the next muted feed clip, a paused card or a
 * page change re-activated a non-mixing session and stopped the viewer's
 * Spotify or Apple Music (Requests board 5548ecb1, 089ebed8, 6610e757).
 */
let claimed = false;
let recording = false;

/** True while the last write here may stop or duck other apps' audio. */
export function sessionClaimed(): boolean {
  return claimed;
}

/** True between configureForRecording() and releaseRecording(). */
export function sessionRecording(): boolean {
  return recording;
}

/** A call that ended leaves its recording session behind; libs/mixWhenSilent hands it back. */
export function claimAfterCall(): void {
  claimed = true;
}

/**
 * Every write below goes through here. During a call the session belongs to
 * the call (libs/callAudioSession): a playback write would cut its microphone
 * and move the voice to the speaker.
 */
async function writeMode(mode: Parameters<typeof setAudioModeAsync>[0]): Promise<void> {
  if (callHoldsAudio()) return;
  await setAudioModeAsync(mode);
}

/** Playback that must be audible with the ringer switch off, and ducks other apps. */
export async function configureForDuckedPlayback(): Promise<void> {
  claimed = true;
  await writeMode({
    allowsRecording: false,
    playsInSilentMode: true,
    shouldPlayInBackground: false,
    interruptionMode: "duckOthers",
  });
}

/**
 * Playback that survives the app going to the background or the screen locking.
 *
 * Use this the moment the user *deliberately* starts something — pressing play
 * on an audio post, opening a video full screen. Do NOT use it for muted feed
 * previews: an autoplaying card that keeps the session alive would go on
 * playing after the user leaves the app, which is the opposite of what the
 * scroll-away pause logic exists to do.
 *
 * `interruptionMode` is "doNotMix" rather than "duckOthers" on purpose. On iOS
 * the Now Playing notification — lock-screen artwork and transport controls —
 * only appears when the session category is doNotMix or auto, so ducking
 * silently costs you the lock-screen controls, which is most of the point of
 * playing in the background at all.
 *
 * Depends on the expo-video config plugin's `supportsBackgroundPlayback`, which
 * writes `UIBackgroundModes: [audio]` into the iOS Info.plist and the
 * FOREGROUND_SERVICE_MEDIA_PLAYBACK permission on Android. Both are already
 * present in the committed `ios/` and `android/` trees — and because those are
 * committed, the plugin never regenerates them, so app.json on its own proves
 * nothing about what a build actually ships.
 */
export async function configureForBackgroundPlayback(): Promise<void> {
  claimed = true;
  await writeMode({
    allowsRecording: false,
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: "doNotMix",
  });
}

/**
 * Hand the session back to its foreground-only default.
 *
 * The default MIXES with other apps. Nothing in the app is audible at this
 * point, and a non-mixing playback category (what "doNotMix" gives) stops the
 * viewer's own music or podcast the moment iOS applies it, even though every
 * video on screen is muted. Music now keeps going until something here plays
 * with sound, which claims the session again through
 * configureForBackgroundPlayback() or expo-video's own "auto" mixing.
 *
 * Pair this with configureForBackgroundPlayback() when a deliberate playback
 * surface unmounts. Skip it and the *next* thing to play — a muted feed
 * preview, a voice note — inherits a session that keeps running in the
 * background, because the category is global to the process and the last
 * writer wins.
 */
export async function releaseBackgroundPlayback(): Promise<void> {
  claimed = false;
  await writeMode({
    allowsRecording: false,
    playsInSilentMode: true,
    shouldPlayInBackground: false,
    interruptionMode: "mixWithOthers",
  });
}

/** Playback that must be audible with the ringer switch off; mixes with other apps. */
export async function configureForPlayback(): Promise<void> {
  await writeMode({
    allowsRecording: false,
    playsInSilentMode: true,
    interruptionMode: "mixWithOthers",
  });
}

/**
 * Switch iOS into the record category.
 * MUST be paired with releaseRecording() once the take finishes, otherwise
 * playback elsewhere in the app stays quiet.
 */
export async function configureForRecording(): Promise<void> {
  recording = true;
  claimed = true;
  await writeMode({
    allowsRecording: true,
    playsInSilentMode: true,
    interruptionMode: "doNotMix",
  });
}

/**
 * Return iOS to the mixing playback category after recording. Safe to call
 * unconditionally.
 *
 * This used to pass only `allowsRecording: false`, so expo-audio filled the
 * rest with its defaults: the "ambient" category, which goes quiet with the
 * ringer switch off. It now hands back the same mixing session as
 * releaseBackgroundPlayback().
 */
export async function releaseRecording(): Promise<void> {
  recording = false;
  await releaseBackgroundPlayback();
}
